import { closeSync, openSync, readSync, writeSync } from 'node:fs'

// SraVaani, the model for the languages of India, is packed for another program (parakeet.cpp). The numbers in it are the same that transcribe.cpp needs, and only the names in front of them differ.
// So that part of the file is written anew, in place, right after the download. It takes a moment and no room.

type Value = string | number | boolean | Value[]
interface Tensor { name: string; dims: bigint[]; type: number; offset: bigint }
/** The kinds of values in such a file: 4 a number, 5 one that can be negative, 6 with decimals, 7 yes or no, 8 a text, 9 a list. */
const SIZES: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 }

/** What stands before the numbers. */
export function header(b: Buffer) {
  let at = 4
  const int = () => { at += 4; return b.readUInt32LE(at - 4) }, long = () => { at += 8; return b.readBigUInt64LE(at - 8) }, text = () => { const n = Number(long()); at += n; return b.toString('utf8', at - n, at) }
  const value = (type: number): Value => {
    if (type === 8) return text()
    if (type === 9) { const of = int(), n = Number(long()); return Array.from({ length: n }, () => value(of)) }
    at += SIZES[type]
    return type === 6 ? b.readFloatLE(at - 4) : type === 7 ? b[at - 1] !== 0 : type === 4 ? b.readUInt32LE(at - 4) : type === 5 ? b.readInt32LE(at - 4) : 0
  }
  if (b.toString('latin1', 0, 4) !== 'GGUF') throw new Error('This is not a speech model.')
  int(); const many = Number(long()), keys = Number(long()), about = new Map<string, Value>()
  for (let i = 0; i < keys; i++) { const k = text(); about.set(k, value(int())) }
  const tensors: Tensor[] = Array.from({ length: many }, () => ({ name: text(), dims: Array.from({ length: int() }, long), type: int(), offset: long() }))
  return { about, tensors, end: at }
}
const NAMES: [RegExp, string][] = [
  [/^encoder\.layers\./, 'enc.blocks.'], [/^encoder\./, 'enc.'], [/norm_feed_forward/, 'norm_ff'], [/feed_forward/, 'ff'], [/norm_self_att/, 'norm_attn'], [/self_attn/, 'attn'], [/pointwise_conv/, 'pointwise'], [/depthwise_conv/, 'depthwise'], [/batch_norm/, 'bn'],
  [/^decoder\.prediction\.embed/, 'pred.embed'], [/^decoder\.prediction\.dec_rnn\.lstm\.weight_ih_l0/, 'pred.lstm.0.Wx'], [/^decoder\.prediction\.dec_rnn\.lstm\.weight_hh_l0/, 'pred.lstm.0.Wh'], [/^decoder\.prediction\.dec_rnn\.lstm\.bias_ih_l0/, 'pred.lstm.0.bias'], [/^decoder\.prediction\.dec_rnn\.lstm\.bias_hh_l0/, 'unused.bias'],
  [/^joint\.joint_net\.2/, 'joint.out'], [/^preprocessor\.featurizer/, 'unused'],
]
function write(tensors: Tensor[], pieces: string[], room: number) {
  const int = (n: number) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b }, long = (n: bigint | number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b }, text = (s: string) => { const b = Buffer.from(s); return Buffer.concat([long(b.length), b]) }
  const float = (n: number) => { const b = Buffer.alloc(4); b.writeFloatLE(n); return b }, P = 'stt.parakeet.', E = `${P}encoder.`, F = 'stt.frontend.'
  const whole = (o: Record<string, number>, p: string) => Object.entries(o).map(([k, v]) => [text(p + k), int(v < 0 || /context_(left|right)$/.test(k) ? 5 : 4), int(v)]), words = (o: Record<string, string>, p = '') => Object.entries(o).map(([k, v]) => [text(p + k), int(8), text(v)])
  const list = (k: string, of: number, l: Buffer[]) => [text(k), int(9), int(of), long(l.length), ...l]
  const about = [
    ...words({ 'general.architecture': 'parakeet', 'general.name': 'SraVaani 1.0', 'general.license': 'mit', 'general.repo_url': 'https://huggingface.co/ARTPARK-IISc/SraVaani-1.0', 'stt.variant': 'sravaani-1.0', [`${P}head_kind`]: 'tdt', 'tokenizer.ggml.model': 'bpe', [`${E}att_context_style`]: 'regular', [`${E}conv_norm_type`]: 'batch_norm', [`${P}joint.activation`]: 'relu', [`${F}type`]: 'mel', [`${F}window`]: 'hann', [`${F}normalize`]: 'per_feature' }),
    ...whole({ unknown_token_id: 0, blank_token_id: pieces.length }, 'tokenizer.ggml.'), ...whole({ n_layers: 17, d_model: 1024, n_heads: 8, d_ff: 4096, conv_kernel: 9, subsampling_factor: 8, subsampling_channels: 256, pos_emb_max_len: 5000, att_context_left: -1, att_context_right: -1, conv_context_left: 4, conv_context_right: 4 }, E),
    ...whole({ 'predictor.hidden': 640, 'predictor.n_layers': 1, 'predictor.vocab': pieces.length + 1, 'joint.hidden': 640, 'joint.num_extra_outputs': 5, 'tdt.max_symbols': 10 }, P), ...whole({ num_mels: 128, sample_rate: 16_000, n_fft: 512, win_length: 400, hop_length: 160 }, F),
    ...['use_bias', 'xscaling'].map(k => [text(E + k), int(7), Buffer.from([1])]), [text('stt.capability.lang_detect'), int(7), Buffer.from([1])],
    ...Object.entries({ dither: 1e-5, pre_emphasis: 0.97, f_min: 0, f_max: 8000 }).map(([k, v]) => [text(F + k), int(6), float(v)]),
    list(`${P}tdt.durations`, 5, [0, 1, 2, 3, 4].map(int)), list('tokenizer.ggml.tokens', 8, [...pieces, '<blank>'].map(text)),
  ]
  const infos = tensors.flatMap(t => [text(NAMES.reduce((n, [from, to]) => n.replace(from, to), t.name)), int(t.dims.length), ...t.dims.map(long), int(t.type), long(t.offset)])
  const all = (fill: number) => Buffer.concat([Buffer.from('GGUF'), int(3), long(tensors.length), long(about.length + 1), ...about.flat(), text('general.description'), int(8), text(' '.repeat(fill)), ...infos])
  // What follows must begin where it began before, so an empty text fills the difference.
  const left = room - all(0).length
  if (left < 0) throw new Error('This speech model is not the expected one.')
  return all(left)
}
/** Makes a file for transcribe.cpp of it. Twice does no harm. */
export function adapt(file: string) {
  const f = openSync(file, 'r+')
  try {
    const b = Buffer.alloc(400_000); readSync(f, b, 0, b.length, 0)
    const { about, tensors, end } = header(b), pieces = about.get('parakeet.tokenizer.pieces') as string[] | undefined, begin = Math.ceil(end / 32) * 32
    if (!pieces) return
    // Two lists of numbers are added up here, where the other program does it each time.
    const find = (k: string) => tensors.find(t => t.name.endsWith(k)), x = find('lstm.bias_ih_l0'), h = find('lstm.bias_hh_l0')
    if (!x || !h || pieces.length !== 5000) throw new Error('This speech model is not the expected one.')
    const n = Number(x.dims[0]) * 4, one = Buffer.alloc(n), two = Buffer.alloc(n)
    readSync(f, one, 0, n, begin + Number(x.offset)); readSync(f, two, 0, n, begin + Number(h.offset))
    for (let i = 0; i < n; i += 4) one.writeFloatLE(one.readFloatLE(i) + two.readFloatLE(i), i)
    const front = write(tensors, pieces, begin)
    writeSync(f, one, 0, n, begin + Number(x.offset)); writeSync(f, front, 0, front.length, 0)
  } finally { closeSync(f) }
}
