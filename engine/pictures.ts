import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA } from './util.ts'

// Google's program for Gemini drops every picture above 10 KB that a tool returns, and tells the model only that there was one. So for Gemini each picture of the screen is put into a folder of this app, and it is told where.

const DIR = join(DATA, 'gemini/screen')
let owner: object | null = null, count = 0
const wipe = () => { try { rmSync(DIR, { recursive: true, force: true }) } catch (e) { console.error('pictures:', e) } }
// After a crash some could still be there, also when another AI is used now.
wipe()
/** Gemini is the one that is running. Which one is chosen in the settings can already be another one, while a task still goes on. */
export const forGemini = () => !!owner
/** From now on pictures become files. Returns what ends that and deletes them. */
export function files(): () => void {
  const mine = owner = {}
  wipe()
  return () => { if (owner !== mine) return; owner = null; wipe() }
}
/** Where this picture is now, or nothing if it goes along with the answer. Only the last three are kept. It never fails: the steps before it are done, and an error would make the AI do them again. */
export function put(image: string): string {
  if (!owner || !image) return ''
  const file = join(DIR, `${++count}.jpg`)
  try { mkdirSync(DIR, { recursive: true, mode: 0o700 }); writeFileSync(file, Buffer.from(image, 'base64'), { mode: 0o600 }); rmSync(join(DIR, `${count - 3}.jpg`), { force: true }); return file } catch (e) { console.error('pictures:', e); return '' }
}
