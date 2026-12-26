import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Google's program for Gemini drops every picture above 10 KB that a tool returns, and tells the model only that there was one. So for Gemini each picture of the screen is put into a folder of this app, and it is told where.

let folder = '', owner = {}, count = 0
/** From now on pictures go into this folder. Returns what ends that and deletes them. */
export function into(dir: string): () => void {
  const mine = owner = {}
  folder = dir; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true, mode: 0o700 })
  return () => { if (owner !== mine) return; folder = ''; rmSync(dir, { recursive: true, force: true }) }
}
/** Where this picture is now, or nothing if it goes along with the answer. Only the last three are kept. */
export function put(image: string): string {
  if (!folder || !image) return ''
  const file = join(folder, `${++count}.jpg`)
  mkdirSync(folder, { recursive: true, mode: 0o700 }); writeFileSync(file, Buffer.from(image, 'base64'), { mode: 0o600 }); rmSync(join(folder, `${count - 3}.jpg`), { force: true })
  return file
}
