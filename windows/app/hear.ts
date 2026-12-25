import { again, type Others } from '../../engine/ears/again.ts'
import { type Ear, finder, open, pace } from '../../engine/ears/open.ts'
import { type Guess, INDIA, likeliest } from '../../engine/ears/which.ts'
import { Listener, type Said } from './listen.ts'

// Listens, in a process of its own: whatever this does to the processor, the logo goes on moving smoothly, and if it ever fails, only this is started again.
// It gets the sound of the microphone and the words that count at once, and tells what was said.
/** `which`: the small model that names the language. `india`: the one for the languages of India. `second`: the careful one, or null to do without it. */
export type ToEars = { sound: Float32Array } | { on: boolean } | { forget: true } | { take: string } | { words: { stop: string; no: string; open: string } } | { review: boolean } | { names: string[] } | { which: string } | { india: string } | { second: string | null }
/** `pace`: how long the quick one needs for three seconds of sound. `second`: whether the careful one is quick enough here. `spoken`: a language of India that this PC has no model for yet. */
export type FromEars = Said | { ready: string; pace: number } | { failed: string } | { second: boolean } | { spoken: string } | { talking: boolean; unsent: string }

const port = (process as unknown as { parentPort: { postMessage(m: FromEars): void; on(e: 'message', f: (m: { data: ToEars }) => void): void } }).parentPort
const tell = (m: FromEars) => port.postMessage(m), [, , model, library] = process.argv
let words: Record<string, RegExp> = {}, review = false, names: string[] = [], listener: Listener | null = null, second: Ear | null = null, wanted = '', was = ''
const others: Others = { which: null, india: null, careful: null }, tired = new Set<'india' | 'careful'>()
const hits = (kind: string, t: string) => words[kind]?.test(t.trim()) ?? false
const note = () => { const m = { talking: listener?.talking ?? false, unsent: listener?.unsent ?? '' }, now = JSON.stringify(m); if (now !== was) { was = now; tell(m) } }

const ear = open(model, { library })
ear.then(async e => tell({ ready: e.device, pace: await pace(e, 'en') }), e => { console.error(e); tell({ failed: e instanceof Error ? e.message : String(e) }) })
/** Another model that reads the same sound again. On a PC that is too slow for it nobody should wait for it. */
async function add(file: string) {
  wanted = file
  try {
    await ear
    const e = await open(file, { library, language: '' }), long = await pace(e)
    if (wanted !== file || long > 2.2) { e.close(); if (wanted === file) tell({ second: false }); return }
    second = e; if (!tired.has('careful')) others.careful = e
    tell({ second: true })
  } catch (e) { console.error(e); tell({ second: false }) }
}
let forIndia: Ear | null = null, asked = false
const heard: Record<string, number> = {}
/** Somebody speaks Marathi or Tamil at a PC that has no model for it. One sentence is not enough, because the small model takes the English of India for such things. */
function notice(g: Guess) {
  const [l, sure] = likeliest(g)
  if (!forIndia && !asked && sure > 0.85 && INDIA.has(l) && (heard[l] = (heard[l] ?? 0) + 1) > 1) { asked = true; tell({ spoken: l }) }
}
/** One after the other, also while the model is still being loaded. */
let line: Promise<void> = ear.then(() => {}, () => {})
port.on('message', ({ data: m }) => {
  if ('words' in m) { words = Object.fromEntries(Object.entries(m.words).map(([k, v]) => [k, new RegExp(v, 'iu')])); return }
  if ('review' in m) { review = m.review; return }
  if ('names' in m) { names = m.names; if (listener) listener.names = names; return }
  if ('second' in m) { if (m.second) void add(m.second); else { wanted = ''; second = others.careful = null } return }
  if ('which' in m) return void ear.then(() => finder(m.which, library)).then(w => { others.which = async s => { const g = await w(s); notice(g); return g } }, e => console.error(e))
  if ('india' in m) {
    // What you say while it is still being loaded waits for it.
    const coming = ear.then(() => open(m.india, { library, language: '' }))
    forIndia = { read: async (sound: Float32Array) => (await coming).read(sound) }; if (!tired.has('india')) others.india = forIndia
    coming.catch(e => { console.error(e); forIndia = others.india = null }); return
  }
  line = line.then(async () => {
    if ('on' in m) {
      listener?.stop(); listener = null
      if (m.on) {
        const e = await ear
        tired.clear(); others.careful = second; others.india = forIndia
        listener = new Listener(s => { tell(s); note() }, e, again(e, others)); listener.names = names; listener.urgent = t => hits('stop', t) || (review && hits('no', t)); listener.unfinished = t => hits('open', t)
        // The PC is busy with something else. Until you switch the microphone on the next time it does without the slowest one.
        listener.slow = () => { const o = others.careful ? 'careful' : 'india'; tired.add(o); others[o] = null }
      }
      note()
    } else if ('forget' in m) { listener?.forget(); note() } else if ('take' in m) { listener?.take(m.take); note() } else if ('sound' in m) { listener?.add(m.sound); note() }
  }).catch(e => console.error(e))
})
