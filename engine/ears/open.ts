import { astray, foreign, type Guess, type Reading } from './which.ts'

/** Something that turns sound into text. The sound has 16,000 numbers a second. */
export interface Ear {
  /** Follows you while you speak, so that "stop" counts before the sentence is over. */
  live?(): Promise<Live>
  /** Reads a stretch that is over. `as`: in this language, and only once. */
  read(sound: Float32Array, names?: string[], as?: string): Promise<string>
  /** The same, and which language it was, as far as it says so. */
  hear?(sound: Float32Array): Promise<Reading>
}
/** `end` gives all of it, a moment after the last sound. */
export interface Live { feed(sound: Float32Array): Promise<string>; end(): Promise<Reading> }

/** The part of the library that is used here. It is loaded only where somebody listens, because it brings a program for the graphics card along. */
interface Stream { feed(s: Float32Array): Promise<unknown>; finalize(): Promise<unknown>; reset(): void; snapshot: { text: string }; text: { display?: string; committed: string; tentative: string } }
interface Session { run(s: Float32Array, o: object): Promise<{ text: string }>; stream(o: object): Promise<Stream> }
interface Finder { run(s: Float32Array): Promise<{ candidates: { code: string; p: number }[] }> }
interface Library { initialize(): Promise<void>; TranscribeModel: { load(path: string, o: object): Promise<{ createSession(o?: object): Session; createLangIdSession(): Finder; backend: string; capabilities: { supportsStreaming: boolean }; dispose(): void }> } }

/** The mark of the language stands behind a sentence, as in "Wo ist mein Kalender? <de-DE>". */
const reading = (t: string): Reading => ({ text: t.replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim(), mark: /<([a-z]{2})-[A-Z]{2}>/.exec(t)?.[1] ?? '' })
const words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
/** Told what to expect, a model sometimes reads that list out instead of what was said. Then three of its words stand next to each other. */
export function recites(text: string, names: string[]) {
  const all = new Set(names.flatMap(words))
  let run = 0
  return words(text).some(w => (run = all.has(w) ? run + 1 : 0) > 2) && names.filter(n => text.toLowerCase().includes(n.toLowerCase())).length > 2
}
/** Reads speech on this computer, with the graphics card if there is one, and otherwise with the processor. It finds out by itself whether it hears Hindi, English or both.
 * `library`: where the library is. `language`: Nemotron has to be told "auto", and Qwen nothing, which is ''. */
export async function open(path: string, { library = 'transcribe-cpp', language = 'auto' } = {}): Promise<Ear & { device: string; close(): void }> {
  const { initialize, TranscribeModel } = (await import(library)) as Library
  await initialize()
  const model = await TranscribeModel.load(path, { backend: 'auto' }), session = model.createSession(), how = language ? { language } : {}
  // It can do one thing at a time, so whoever comes next waits.
  let turn = Promise.resolve()
  const take = () => { let free!: () => void; const mine = turn; turn = new Promise<void>(ok => { free = ok }); return mine.then(() => free) }
  const ear = {
    device: model.backend, close: () => model.dispose(),
    /** `names`: what is on the screen, so that it is written right. */
    async read(sound: Float32Array, names: string[] = [], as = '') {
      const free = await take(), run = async (o: object) => (await session.run(sound, o)).text.trim()
      try {
        if (as) return await run({ language: as })
        let text = await run(names.length ? { ...how, vocabulary: names } : how)
        if (names.length && recites(text, names)) text = await run(how)
        // Read again as English, half of the mistakes in such a stretch are gone.
        return (language === 'auto' && astray({ text, mark: '' }) && await run({ language: 'en' })) || text
      } finally { free() }
    },
    async hear(sound: Float32Array): Promise<Reading> {
      const free = await take()
      try { return reading((await session.run(sound, { ...how, keepSpecialTags: true })).text) } finally { free() }
    },
    async live(): Promise<Live> {
      const free = await take()
      try {
        const s = await session.stream({ ...how, keepSpecialTags: true })
        return { async feed(sound) { await s.feed(sound); const t = s.text; return reading(t.display ?? t.committed + t.tentative).text }, async end() { try { await s.finalize(); return reading(s.snapshot.text) } finally { s.reset(); free() } } }
      } catch (e) { free(); throw e }
    },
  }
  // The first time takes much longer, because the graphics card gets its program then. Nobody should have to wait for that.
  await ear.read(Float32Array.from({ length: 16_000 }, () => (Math.random() - 0.5) * 0.002)).catch(() => '')
  return ear
}
/** Without the silence before and after the words, which only makes the small model less sure. */
export function trim(sound: Float32Array) {
  const n = 320, loud = Array.from({ length: Math.floor(sound.length / n) }, (_, i) => { let q = 0; for (let k = i * n; k < (i + 1) * n; k++) q += sound[k] ** 2; return Math.sqrt(q / n) }), high = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.95)] * 0.1
  const from = loud.findIndex(v => v > high), to = loud.findLastIndex(v => v > high), cut = sound.subarray(Math.max(0, (from - 4) * n), (to + 5) * n)
  return from < 0 || cut.length < 9600 ? sound : cut
}
/** The small model that only says which language it hears. It needs a moment of 0.5 seconds at least. */
export async function finder(path: string, library = 'transcribe-cpp'): Promise<(sound: Float32Array) => Promise<Guess>> {
  const { initialize, TranscribeModel } = (await import(library)) as Library
  await initialize()
  const s = (await TranscribeModel.load(path, { backend: 'auto' })).createLangIdSession(), run = async (sound: Float32Array): Promise<Guess> => sound.length < 8000 ? {} : Object.fromEntries((await s.run(trim(sound))).candidates.filter(c => c.p > 0.001).map(c => [c.code, c.p]))
  await run(new Float32Array(16_000).map(() => (Math.random() - 0.5) * 0.002)).catch(() => {})
  return run
}
/** What was said, and whether the first listener does not know that language, so that this text is the right one. `which`: without it, most languages are still told apart. */
export async function understand(ear: Ear, sound: Float32Array, which: ((sound: Float32Array) => Promise<Guess | null>) | null, first = 'hi', had?: Reading): Promise<{ text: string; foreign: boolean }> {
  const r = had ?? await ear.hear!(sound), odd = astray(r)
  if (!odd && (r.mark === first || (first === 'hi' && (r.mark === 'en' || /[\u0900-\u097f]/.test(r.text))))) return { text: r.text, foreign: false }
  const other = foreign(r, await which?.(sound).catch(() => null) ?? null, first)
  // Read again as English, half of the mistakes in such a stretch are gone.
  return { text: (!other && odd && first === 'hi' && await ear.read(sound, [], 'en')) || r.text, foreign: other }
}
/** How long it needs for three seconds of sound, in seconds. */
export async function pace(ear: Ear, as?: string) {
  const sound = Float32Array.from({ length: 48_000 }, (_, i) => Math.sin(i * 0.06) * Math.sin(i * 0.0011) * 0.2), from = performance.now()
  await ear.read(sound, [], as)
  return (performance.now() - from) / 1000
}
