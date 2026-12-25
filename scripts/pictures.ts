import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Everything that is shown, without the parts that touch the screen, the mouse or the microphone.
const VIEWS = ['Look', 'Board', 'Pet', 'PetViews', 'Answer', 'Figure', 'Logo', 'Orb', 'Cards', 'Pages', 'Desk']
// Draws the logo, its cards and the window in every state, on light and on dark, into the folder "pictures". Nothing appears on the screen.
const root = join(import.meta.dirname, '..'), out = join(root, 'pictures'), dir = mkdtempSync(join(tmpdir(), 'opendive-pictures-'))
try {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out)
  execFileSync('swiftc', ['-swift-version', '5', '-parse-as-library', ...VIEWS.map(f => join(root, `native/${f}.swift`)), join(root, 'scripts/shots.swift'), '-o', join(dir, 'shots')], { stdio: 'inherit' })
  execFileSync(join(dir, 'shots'), [out], { stdio: 'inherit', env: { ...process.env, OPENDIVE_ART: join(root, 'art') } })
  console.log(`The pictures are in ${out}`)
} finally { rmSync(dir, { recursive: true, force: true }) }
