import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { newer, signed } from '../engine/update.ts'
import { dmg } from './dmg.ts'

/**
 * Publishes a new version. Everybody who has the app gets it by itself within minutes, and sees "Restart to Update".
 * npm run release            the next version: 1.0.0, then 1.0.1, 1.0.2 …
 * npm run release 1.1.0      this version
 */
const ROOT = join(import.meta.dirname, '..'), FILE = join(ROOT, 'package.json')
/** What the others need to build the app. Nothing else is packed. */
const PARTS = ['engine', 'native', 'scripts', 'art', 'package.json', 'README.md', 'LICENSE']
/** Not in this folder, which is public, and not with the app's data, which "npm run remove" deletes. */
const KEY = join(homedir(), '.config/opendive/release-key.pem')

class Problem extends Error {}
const read = () => JSON.parse(readFileSync(FILE, 'utf8')) as { version: string; updates: { from: string; key: string; signer?: string } }
const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const works = (cmd: string, ...args: string[]) => { try { run(cmd, ...args); return true } catch { return false } }
const show = (cmd: string, ...args: string[]) => { execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' }) }

/** The key that proves that a version is from you. Without it nobody can send an update, and that includes you: keep a copy of the file. */
function key() {
  const known = read().updates.key
  if (!existsSync(KEY)) {
    if (known) throw new Problem(`The key that signs updates is missing: ${KEY}\nPut your copy of it there. The apps that are out there take updates from no other key.`)
    mkdirSync(dirname(KEY), { recursive: true, mode: 0o700 })
    writeFileSync(KEY, generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' })
    console.log(`Made the key that signs your updates: ${KEY}\nKeep a copy of this file in a safe place and never share it.`)
  }
  const own = createPrivateKey(readFileSync(KEY)), open = createPublicKey(own), text = open.export({ format: 'der', type: 'spki' }).toString('base64')
  if (known && known !== text) throw new Problem(`The key in ${KEY} is not the one in package.json, so nobody could install this update.`)
  if (!known) writeFileSync(FILE, readFileSync(FILE, 'utf8').replace(/("key": )""/, `$1"${text}"`))
  if (read().updates.key !== text) throw new Problem('The key could not be written into package.json.')
  return { own, open }
}

/** Puts back what was changed here, if the version does not come out. */
let undo = () => {}
const dir = mkdtempSync(join(tmpdir(), 'opendive-release-'))
try {
  const repo = read().updates.from.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases$/)?.[1]
  if (!repo) throw new Problem('"updates.from" in package.json has to look like https://github.com/you/opendive/releases')
  if (!works('gh', 'auth', 'status')) throw new Problem('Sign in to GitHub first: gh auth login')
  if (!works('git', 'remote', 'get-url', 'origin') || !works('gh', 'repo', 'view', repo)) throw new Problem(`This folder is not on GitHub yet. Once:\n\n  git init -b main && git add -A && git commit -m "OpenDive"\n  gh repo create ${repo} --public --source . --push`)
  if (run('gh', 'repo', 'view', repo, '--json', 'visibility', '-q', '.visibility') !== 'PUBLIC') throw new Problem(`${repo} is private, so nobody else could download the updates.`)
  const open = run('git', 'status', '--porcelain')
  if (open) throw new Problem(`Some changes are not committed yet:\n\n${open}\n\nLook through them, because they become public. Then:  git add -A && git commit -m "What is new"`)

  const out = (v: string) => works('gh', 'release', 'view', `v${v}`, '--repo', repo), now = read().version, wish = process.argv[2]
  if (wish && !/^\d+\.\d+\.\d+$/.test(wish)) throw new Problem('A version looks like this: 1.2.0')
  let version = wish ?? now
  // The next number that is free. One can be taken by a version that was only kept, like 1.0.3.
  while (!wish && out(version)) version = version.replace(/\d+$/, n => String(Number(n) + 1))
  if (newer(now, version)) throw new Problem(`${version} is older than ${now}. Nobody would get it.`)
  if (out(version)) throw new Problem(`Version ${version} is already out. Take a higher number.`)

  const kept = [FILE, join(ROOT, 'package-lock.json')].map(f => [f, readFileSync(f)] as const)
  undo = () => { for (const [f, d] of kept) writeFileSync(f, d) }
  const { own, open: check } = key()
  if (version !== now) run('npm', 'version', version, '--no-git-tag-version')

  // The engine is what fetches updates. If it did not start, nobody could get the next version either.
  console.log('Testing the engine.')
  try { show(process.execPath, '--test', '--test-reporter=dot', '--test-timeout=200000', 'test/engine.test.ts', 'test/update.test.ts') } catch { throw new Problem('A test of the engine failed, so nothing was published.') }
  // An update that cannot be built is of no use to anybody. So it is packed, unpacked and built here first, as it will be there.
  console.log(`Building version ${version} the way the others will. This takes about a minute.`)
  const pack = join(dir, 'opendive.tar.gz'), there = join(dir, 'opendive')
  mkdirSync(there)
  for (const p of PARTS) run('cp', '-R', join(ROOT, p), there)
  execFileSync('/usr/bin/tar', ['--exclude', '.DS_Store', '--no-xattrs', '-czf', pack, '-C', dir, 'opendive'], { env: { ...process.env, COPYFILE_DISABLE: '1' } })
  rmSync(there, { recursive: true })
  execFileSync('/usr/bin/tar', ['-xzf', pack, '-C', dir])
  show(process.execPath, join(there, 'scripts/app.ts'), 'build', join(dir, 'built'))
  const sha256 = createHash('sha256').update(readFileSync(pack)).digest('hex'), signature = sign(null, signed(version, sha256), own)
  if (!verify(null, signed(version, sha256), check, signature)) throw new Problem('The signature does not fit.')
  // The finished app, for everybody who has no tools to build with.
  console.log('Making the disk image for the Mac.')
  const mac = await dmg(join(dir, 'mac')), known = read().updates.signer
  if (!mac.signer || known && known !== mac.signer) throw new Problem('The app is not signed with the certificate that everybody knows it by. After such an update they would have to allow it everything again.')
  if (!known) writeFileSync(FILE, readFileSync(FILE, 'utf8').replace(/("updates": \{[^}]*"key": "[^"]*")/, `$1, "signer": "${mac.signer}"`))
  const whole = createHash('sha256').update(readFileSync(mac.zip)).digest('hex')
  const latest = join(dir, 'latest.json')
  writeFileSync(latest, JSON.stringify({ version, sha256, signature: signature.toString('base64'), app: { sha256: whole, signature: sign(null, signed(version, whole, true), own).toString('base64') } }))

  if (run('git', 'status', '--porcelain')) run('git', 'commit', '-am', `Version ${version}`)
  undo = () => {}
  show('git', 'push', 'origin', 'HEAD')
  const get = `curl -fL https://github.com/${repo}/releases/latest/download/opendive.tar.gz | tar xz && cd opendive && npm start`
  show('gh', 'release', 'create', `v${version}`, mac.image, pack, mac.zip, latest, '--repo', repo, '--target', run('git', 'rev-parse', 'HEAD'), '--title', `OpenDive ${version}`, '--latest',
    '--notes', `If you already have OpenDive on a Mac, it updates itself.\n\n**Mac:** download OpenDive.dmg below, open it and drag OpenDive onto Applications. It needs macOS 26 and a Mac with Apple's own processor (M1 or later). The first time, macOS says that it could not check the app, because it is not registered with Apple. Choose "Done", then open System Settings > Privacy & Security, scroll down and choose "Open Anyway".\n\nIf you would rather build it on your own Mac, with [Node.js 24](https://nodejs.org) and Apple's command line tools (\`xcode-select --install\`), run this in the Terminal:\n\n\`\`\`\n${get}\n\`\`\`\n\n**Windows:** download OpenDive-Setup.exe below and open it. It is added about ten minutes after the release, once its tests have passed. Windows warns because the file is not signed: choose "More info", then "Run anyway".`)
  console.log(`\nVersion ${version} is out. The apps of the others look for it every five minutes.\nWhoever does not have the app yet: https://github.com/${repo}/releases/latest/download/OpenDive.dmg\n`)
} catch (e) { undo(); console.error(e instanceof Problem ? e.message : e); process.exitCode = 1 } finally { rmSync(dir, { recursive: true, force: true }) }
