import { type Ear, open, pace } from '../../engine/ears/open.ts'
import { Listener, type Said } from './listen.ts'

// Listens, in a process of its own: whatever this does to the processor, the logo goes on moving smoothly, and if it ever fails, only this is started again.
// It gets the sound of the microphone and the words that count at once, and tells what was said.
export type ToEars = { sound: Float32Array } | { on: boolean } | { forget: true } | { words: { stop: string; no: string; open: string } } | { review: boolean } | { names: string[] } | { second: string | null }
/** `pace`: how long the quick one needs for three seconds of sound. `second`: whether the slow one is quick enough here. */
export type FromEars = Said | { ready: string; pace: number } | { failed: string } | { second: boolean } | { talking: boolean; unsent: string }

const port = (process as unknown as { parentPort: { postMessage(m: FromEars): void; on(e: 'message', f: (m: { data: ToEars }) => void): void } }).parentPort
const tell = (m: FromEars) => port.postMessage(m), [, , model, library] = process.argv
let words: Record<string, RegExp> = {}, review = false, names: string[] = [], listener: Listener | null = null, second: Ear | null = null, wanted = '', was = ''
const hits = (kind: string, t: string) => words[kind]?.test(t.trim()) ?? false
const note = () => { const m = { talking: listener?.talking ?? false, unsent: listener?.unsent ?? '' }, now = JSON.stringify(m); if (now !== was) { was = now; tell(m) } }

const ear = open(model, { library })
ear.then(async e => tell({ ready: e.device, pace: await pace(e, 'en') }), e => { console.error(e); tell({ failed: e instanceof Error ? e.message : String(e) }) })
/** Another model that reads the same sound again. On a PC that is too slow for it nobody should wait for it. */
async function add(file: string) {
  wanted = file
  try {
    await ear
    const e = await open(file, { library, language: undefined }), long = await pace(e)
    if (wanted !== file || long > 2.2) { e.close(); if (wanted === file) tell({ second: false }); return }
    second = e; if (listener) listener.second = e
    tell({ second: true })
  } catch (e) { console.error(e); tell({ second: false }) }
}
/** One after the other, also while the model is still being loaded. */
let line: Promise<void> = ear.then(() => {}, () => {})
port.on('message', ({ data: m }) => {
  if ('words' in m) { words = Object.fromEntries(Object.entries(m.words).map(([k, v]) => [k, new RegExp(v, 'iu')])); return }
  if ('review' in m) { review = m.review; return }
  if ('names' in m) { names = m.names; if (listener) listener.names = names; return }
  if ('second' in m) { if (m.second) void add(m.second); else { wanted = ''; second = null; if (listener) listener.second = null } return }
  line = line.then(async () => {
    if ('on' in m) {
      listener?.stop(); listener = null
      if (m.on) { listener = new Listener(s => { tell(s); note() }, await ear, second); listener.names = names; listener.urgent = t => hits('stop', t) || (review && hits('no', t)); listener.unfinished = t => hits('open', t) }
      note()
    } else if ('forget' in m) { listener?.forget(); note() } else if ('sound' in m) { listener?.add(m.sound); note() }
  }).catch(e => console.error(e))
})
