import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statfsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { adapt } from './adapt.ts'

/** A file that is too large to come with the app. It is fetched once, from a fixed version, and used only if it is exactly the expected one. */
export interface Wanted { file: string; size: number; sha256: string; url: string; /** What is done to it once, after it has arrived. */ then?: (file: string) => void }
/** Reads Hindi, English and both mixed, and 25 other languages. Made by NVIDIA (Nemotron 3.5 ASR, licence OpenMDW-1.1), packed for transcribe.cpp. */
export const NEMOTRON: Wanted = {
  file: 'nemotron-3.5-asr-streaming-0.6b-Q8_0.gguf', size: 751_094_240, sha256: 'b94545b313b3223fda7b2857a52681da813935c2127643d1e9ff0c23d988089c',
  url: 'https://huggingface.co/handy-computer/nemotron-3.5-asr-streaming-0.6b-gguf/resolve/53ce288f69326b415aeef030cfcb02a08a8096dd/nemotron-3.5-asr-streaming-0.6b-Q8_0.gguf',
}
/** Slower, but it seldom mishears a name. Made by Alibaba's Qwen team (Qwen3-ASR 1.7B, licence Apache 2.0), packed for transcribe.cpp. */
export const QWEN: Wanted = {
  file: 'Qwen3-ASR-1.7B-Q5_K_M.gguf', size: 1_517_290_464, sha256: '034c557fe92ff8fcd9a9c041cbdaad347be0a86a58d3a348f63cf3f0180879d0',
  url: 'https://huggingface.co/handy-computer/Qwen3-ASR-1.7B-gguf/resolve/0e0a596e3959c3f3f2ab7d443a5b6f0f4a4bba6f/Qwen3-ASR-1.7B-Q5_K_M.gguf',
}
/** Tells 107 languages apart. Made by SpeechBrain (VoxLingua107 ECAPA-TDNN, licence Apache 2.0), packed for transcribe.cpp. */
export const FINDER: Wanted = {
  file: 'lang-id-voxlingua107-ecapa-Q8_0.gguf', size: 26_693_632, sha256: '063e6cb0af3d53085fc7d68356dfde5ecee2ffa7bc79855f7e4ff930081bfe3a',
  url: 'https://huggingface.co/handy-computer/lang-id-voxlingua107-ecapa-gguf/resolve/e59f0f3847e77723b7d58447ef9456fa0c7e9436/lang-id-voxlingua107-ecapa-Q8_0.gguf',
}
/** Reads Marathi, Malayalam, Tamil, Telugu, Kannada, Bengali and more than 50 other languages of India, and finds out by itself which it is.
 * Made by the Indian Institute of Science in Bangalore (SraVaani 1.0 by ARTPARK, licence MIT), packed for parakeet.cpp by Henil1. */
export const SRAVAANI: Wanted = {
  file: 'sravaani-1.0-Q8_0.gguf', size: 659_828_768, sha256: '9f27be85a0da3f11629038db17ff4ae92246e65497f4da1659de5322db794669',
  url: 'https://huggingface.co/Henil1/Sravaani-1.0-GGUF/resolve/0d36e7ce4136ecd7f7f6caf7f20cba9cec192658/sravaani-q8_0.gguf', then: adapt,
}
export const path = (dir: string, m: Wanted) => join(dir, m.file)
export const have = (dir: string, m: Wanted) => { try { return statSync(path(dir, m)).size === m.size } catch { return false } }

/** Fetches it, or the rest of it if an earlier try did not finish. `progress`: from 0 to 1. */
export async function fetchFile(dir: string, m: Wanted, progress: (part: number) => void, get: typeof fetch = fetch, stop?: AbortSignal): Promise<void> {
  if (have(dir, m)) return
  mkdirSync(dir, { recursive: true })
  const part = `${path(dir, m)}.part`, was = existsSync(part) ? statSync(part).size : 0, from = was < m.size ? was : 0
  const { bavail, bsize } = statfsSync(dir)
  if (bavail * bsize < m.size - from + 300e6) throw new Error(`There is not enough room on this disk. It needs ${((m.size - from) / 1e9 + 0.3).toFixed(1)} GB.`)
  let r: Response
  try { r = await get(m.url, { headers: from ? { range: `bytes=${from}-` } : {}, signal: stop }) } catch { throw new Error('There is no connection to the download. Try again in a moment.') }
  if (!r.ok || !r.body) throw new Error(`The download does not answer (${r.status}). Try again later.`)
  // A server that does not know how to go on sends everything again.
  let at = r.status === 206 ? from : 0, told = 0
  const out = createWriteStream(part, { flags: at ? 'a' : 'w' })
  try {
    for await (const d of r.body as unknown as AsyncIterable<Uint8Array>) {
      if (!out.write(d)) await new Promise<void>(ok => out.once('drain', () => ok()))
      at += d.length
      if (at > m.size) throw new Error('The download is not what it should be, so it was thrown away. Try again.')
      if (at / m.size - told > 0.004) { told = at / m.size; progress(told) }
    }
  } catch (e) { throw e instanceof Error && /thrown away/.test(e.message) ? e : new Error('The download was interrupted. Try again, and it goes on where it stopped.') } finally { await new Promise<void>(ok => out.end(() => ok())) }
  if (at < m.size) throw new Error('The download was interrupted. Try again, and it goes on where it stopped.')
  const h = createHash('sha256')
  for await (const d of createReadStream(part, { highWaterMark: 1 << 20 })) h.update(d as Buffer)
  if (h.digest('hex') !== m.sha256) { rmSync(part, { force: true }); throw new Error('The download is not what it should be, so it was thrown away. Try again.') }
  m.then?.(part)
  renameSync(part, path(dir, m))
  progress(1)
}
