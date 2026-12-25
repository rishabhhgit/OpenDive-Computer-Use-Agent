import { execFile, execFileSync } from 'node:child_process'
import { renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

// Puts a downloaded version in the place of the app. It is started by engine/update.ts out of the new version, and outlives the old one:
// it waits until that has quit, changes the two, and opens the app again, whatever happens here.
const [app, dir, pid] = process.argv.slice(2), next = join(dir, 'OpenDive.app'), old = join(dir, 'old.app')
const runs = () => { try { process.kill(Number(pid), 0); return true } catch { return false } }
for (let i = 0; i < 100 && runs(); i++) await new Promise(r => setTimeout(r, 100))
/** To another disk nothing can be moved, only copied. */
function move(from: string, to: string) {
  try { renameSync(from, to) } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
    execFileSync('/usr/bin/ditto', [from, to]); rmSync(from, { recursive: true, force: true })
  }
}
try {
  move(app, old)
  // If the new one does not get there, the old one comes back.
  try { move(next, app) } catch (e) { rmSync(app, { recursive: true, force: true }); move(old, app); throw e }
} catch (e) { console.error('update:', e) }
execFile('/usr/bin/open', [app], () => rmSync(dir, { recursive: true, force: true }))
