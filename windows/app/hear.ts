import { open } from '../../engine/ears/nemotron.ts'
import { Listener, type Said } from './listen.ts'

// Listens, in a process of its own: whatever this does to the processor, the logo goes on moving smoothly, and if it ever fails, only this is started again.
// It gets the sound of the microphone and the words that count at once, and tells what was said.
export type ToEars = { sound: Float32Array } | { on: boolean } | { forget: true } | { words: { stop: string; no: string; open: string } } | { review: boolean }
export type FromEars = Said | { ready: string } | { failed: string } | { talking: boolean; unsent: string }

const port = (process as unknown as { parentPort: { postMessage(m: FromEars): void; on(e: 'message', f: (m: { data: ToEars }) => void): void } }).parentPort
const tell = (m: FromEars) => port.postMessage(m)
let words: Record<string, RegExp> = {}, review = false, listener: Listener | null = null, was = ''
const hits = (kind: string, t: string) => words[kind]?.test(t.trim()) ?? false
const note = () => { const m = { talking: listener?.talking ?? false, unsent: listener?.unsent ?? '' }, now = JSON.stringify(m); if (now !== was) { was = now; tell(m) } }

const ear = open(process.argv[2], process.argv[3] === 'cpu' ? 'cpu' : 'auto')
ear.then(e => tell({ ready: e.device }), e => { console.error(e); tell({ failed: e instanceof Error ? e.message : String(e) }) })
/** One after the other, also while the model is still being loaded. */
let line: Promise<void> = ear.then(() => {}, () => {})
port.on('message', ({ data: m }) => {
  if ('words' in m) { words = Object.fromEntries(Object.entries(m.words).map(([k, v]) => [k, new RegExp(v, 'iu')])); return }
  if ('review' in m) { review = m.review; return }
  line = line.then(async () => {
    if ('on' in m) {
      listener?.stop(); listener = null
      if (m.on) { listener = new Listener(s => { tell(s); note() }, await ear); listener.urgent = t => hits('stop', t) || (review && hits('no', t)); listener.unfinished = t => hits('open', t) }
      note()
    } else if ('forget' in m) { listener?.forget(); note() } else if ('sound' in m) { listener?.add(m.sound); note() }
  }).catch(e => console.error(e))
})
