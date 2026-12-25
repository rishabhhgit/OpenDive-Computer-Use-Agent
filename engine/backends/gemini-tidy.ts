import { execFile } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { cleanEnv, DATA, sleep } from '../util.ts'

// Deletes conversations that this app had with Gemini from the files of Google's program: first with its own command, then the pictures, which that command leaves behind.
// It is told the ids, which only this app's conversations have, and runs by itself because it has to wait until the program has let go of them.
const BASE = join(homedir(), '.gemini/antigravity-cli')
const clean = (id: string) => new Promise<void>(ok => { execFile('agy', ['conversations', 'clean', '--yes', id], { cwd: DATA, env: cleanEnv(), timeout: 20_000, windowsHide: true }, () => ok()) })
for (const id of process.argv.slice(2)) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) continue
  const kept = join(BASE, 'conversations', `${id}.db`)
  for (let i = 0; i < 6 && existsSync(kept); i++) { await sleep(1200); await clean(id) }
  // Still in use: the next start tries again.
  if (existsSync(kept)) continue
  rmSync(join(BASE, 'brain', id), { recursive: true, force: true })
  rmSync(join(DATA, 'gemini/open', id), { force: true })
}
