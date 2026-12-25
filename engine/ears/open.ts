/** Something that turns sound into text. The sound has 16,000 numbers a second. */
export interface Ear {
  /** Follows you while you speak, so that "stop" counts before the sentence is over. */
  live?(): Promise<Live>
  /** Reads a stretch that is over. */
  read(sound: Float32Array, names?: string[]): Promise<string>
}
/** `end` gives the whole text, a moment after the last sound. */
export interface Live { feed(sound: Float32Array): Promise<string>; end(): Promise<string> }

/** The part of the library that is used here. It is loaded only where somebody listens, because it brings a program for the graphics card along. */
interface Stream { feed(s: Float32Array): Promise<unknown>; finalize(): Promise<unknown>; reset(): void; snapshot: { text: string }; text: { display?: string; committed: string; tentative: string } }
interface Session { run(s: Float32Array, o: object): Promise<{ text: string }>; stream(o: object): Promise<Stream> }
interface Library { initialize(): Promise<void>; TranscribeModel: { load(path: string, o: object): Promise<{ createSession(o?: object): Session; backend: string; capabilities: { supportsStreaming: boolean }; dispose(): void }> } }

const words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
/** Told what to expect, a model sometimes reads that list out instead of what was said. Then three of its words stand next to each other. */
export function recites(text: string, names: string[]) {
  const all = new Set(names.flatMap(words))
  let run = 0
  return words(text).some(w => (run = all.has(w) ? run + 1 : 0) > 2) && names.filter(n => text.toLowerCase().includes(n.toLowerCase())).length > 2
}
/** Reads speech on this computer, with the graphics card if there is one, and otherwise with the processor. It finds out by itself whether it hears Hindi, English or both.
 * `library`: where the library is. `language`: Nemotron has to be told "auto", and Qwen nothing. */
export async function open(path: string, { library = 'transcribe-cpp', language = 'auto' as string | undefined } = {}): Promise<Ear & { device: string; close(): void }> {
  const { initialize, TranscribeModel } = (await import(library)) as Library
  await initialize()
  const model = await TranscribeModel.load(path, { backend: 'auto' }), session = model.createSession(), how = language ? { language } : {}
  // It can do one thing at a time, so whoever comes next waits.
  let turn = Promise.resolve()
  const take = () => { let free!: () => void; const mine = turn; turn = new Promise<void>(ok => { free = ok }); return mine.then(() => free) }
  const ear = {
    device: model.backend, close: () => model.dispose(),
    /** `names`: what is on the screen, so that it is written right. */
    async read(sound: Float32Array, names: string[] = []) {
      const free = await take()
      try {
        const text = (await session.run(sound, names.length ? { ...how, vocabulary: names } : how)).text.trim()
        return names.length && recites(text, names) ? (await session.run(sound, how)).text.trim() : text
      } finally { free() }
    },
    async live(): Promise<Live> {
      const free = await take()
      try {
        const s = await session.stream(how)
        return { async feed(sound) { await s.feed(sound); const t = s.text; return t.display ?? t.committed + t.tentative }, async end() { try { await s.finalize(); return s.snapshot.text.trim() } finally { s.reset(); free() } } }
      } catch (e) { free(); throw e }
    },
  }
  // The first time takes much longer, because the graphics card gets its program then. Nobody should have to wait for that.
  await ear.read(Float32Array.from({ length: 16_000 }, () => (Math.random() - 0.5) * 0.002)).catch(() => '')
  return ear
}
/** How long it needs for three seconds of sound, in seconds. */
export async function pace(ear: Ear) {
  const sound = Float32Array.from({ length: 48_000 }, (_, i) => Math.sin(i * 0.06) * Math.sin(i * 0.0011) * 0.2), from = performance.now()
  await ear.read(sound)
  return (performance.now() - from) / 1000
}
