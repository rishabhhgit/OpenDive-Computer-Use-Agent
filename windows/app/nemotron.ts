import type { Ear, Live } from './listen.ts'

/** The part of the library that is used here. It is loaded only where somebody listens, because it brings a program for the graphics card along. */
interface Stream { feed(s: Float32Array): Promise<unknown>; reset(): void; text: { display?: string; committed: string; tentative: string } }
interface Session { run(s: Float32Array, o: object): Promise<{ text: string }>; stream(o: object): Promise<Stream> }
interface Library { initialize(): Promise<void>; TranscribeModel: { load(path: string, o: object): Promise<{ createSession(o?: object): Session; backend: string; capabilities: { supportsStreaming: boolean }; dispose(): void }> } }

/** Reads speech on this PC, with the graphics card if there is one, and otherwise with the processor. It finds out by itself whether it hears Hindi, English or both. */
export async function open(path: string, backend: 'auto' | 'cpu' = 'auto'): Promise<Ear & { device: string; close(): void }> {
  const { initialize, TranscribeModel } = (await import('transcribe-cpp' as string)) as Library
  await initialize()
  const model = await TranscribeModel.load(path, { backend }), session = model.createSession(), how = { language: 'auto' }
  // It can do one thing at a time, so whoever comes next waits.
  let turn = Promise.resolve()
  const take = () => { let free!: () => void; const mine = turn; turn = new Promise<void>(ok => { free = ok }); return mine.then(() => free) }
  const ear = {
    device: model.backend, close: () => model.dispose(),
    async read(sound: Float32Array) { const free = await take(); try { return (await session.run(sound, how)).text.trim() } finally { free() } },
    async live(): Promise<Live> {
      const free = await take()
      try {
        const s = await session.stream(how)
        return { async feed(sound) { await s.feed(sound); const t = s.text; return t.display ?? t.committed + t.tentative }, async end() { s.reset(); free() } }
      } catch (e) { free(); throw e }
    },
  }
  // The first time takes much longer, because the graphics card gets its program then. Nobody should have to wait for that.
  await ear.read(Float32Array.from({ length: 16_000 }, () => (Math.random() - 0.5) * 0.002)).catch(() => '')
  return ear
}
