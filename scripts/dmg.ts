import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Makes what somebody downloads who has no tools: OpenDive.dmg to install it, and OpenDive-mac.zip, which the app takes to update itself.
 * node scripts/dmg.ts <folder>
 */
/** The Node that goes into the app, as its makers have signed it. */
const NODE = { version: 'v24.24.0', sha256: 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14' }
const sha = (d: Buffer) => createHash('sha256').update(d).digest('hex')
const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'] })

/** It is fetched once and kept. */
async function node(): Promise<string> {
  const dir = join(homedir(), '.cache/opendive', `node-${NODE.version}`), at = join(dir, 'bin/node')
  if (existsSync(at)) return at
  const name = `node-${NODE.version}-darwin-arm64`, r = await fetch(`https://nodejs.org/dist/${NODE.version}/${name}.tar.gz`), d = Buffer.from(await r.arrayBuffer())
  if (!r.ok || sha(d) !== NODE.sha256) throw new Error(`Node ${NODE.version} could not be downloaded, or it is not the right one.`)
  mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'pack.tar.gz'), d)
  run('/usr/bin/tar', '-xzf', join(dir, 'pack.tar.gz'), '-C', dir, '--strip-components', '1', `${name}/bin/node`, `${name}/LICENSE`)
  return at
}
/** What macOS knows the app by: the fingerprint of the certificate it is signed with. */
const signer = (app: string) => /certificate leaf = H"([0-9a-f]{40})"/.exec(String(execFileSync('/usr/bin/codesign', ['-d', '-r-', app], { stdio: ['ignore', 'pipe', 'ignore'] })))?.[1] ?? ''
export async function dmg(dir: string): Promise<{ image: string; zip: string; signer: string }> {
  const built = join(dir, 'built'), stage = join(dir, 'stage'), image = join(dir, 'OpenDive.dmg'), zip = join(dir, 'OpenDive-mac.zip'), app = join(stage, 'OpenDive.app')
  mkdirSync(stage, { recursive: true })
  run(process.execPath, join(import.meta.dirname, 'app.ts'), 'whole', built, await node())
  cpSync(join(built, 'OpenDive.app'), app, { recursive: true, verbatimSymlinks: true })
  run('/usr/bin/codesign', '--verify', '--strict', '--deep', app)
  run('/usr/bin/ditto', '-c', '-k', '--keepParent', app, zip)
  // Next to the app, so that one only has to be drawn onto the other.
  symlinkSync('/Applications', join(stage, 'Applications'))
  run('/usr/bin/hdiutil', 'create', '-quiet', '-volname', 'OpenDive', '-srcfolder', stage, '-fs', 'HFS+', '-format', 'ULFO', '-ov', image)
  return { image, zip, signer: signer(app) }
}
if (import.meta.main) { const d = await dmg(process.argv[2]); for (const f of [d.image, d.zip]) console.log(f, `${(readFileSync(f).length / 1e6).toFixed(1)} MB`) }
