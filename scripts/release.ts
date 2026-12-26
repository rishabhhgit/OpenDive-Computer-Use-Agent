import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { newer, signed } from '../engine/update.ts'
import { signed as signedWindows } from '../windows/app/signed.ts'
import { dmg } from './dmg.ts'

/**
 * Publishes a new version. Everybody who has the app gets it by itself within minutes, and sees "Restart to Update".
 * The Mac app is made here, the Windows app on a real Windows on GitHub. Until both are there, tested and signed, the version is only a pre-release that no app takes.
 * Then it becomes the newest one, for everybody at the same moment. This takes about a quarter of an hour.
 * npm run release                the next version: 1.0.0, then 1.0.1, 1.0.2 …
 * npm run release 1.1.0          this version
 * npm run release try            the next version, only to try it: it is built, tested and signed, but nobody gets it as an update. If it is not good, take the next number
 * npm run release finish         gives a version that was only tried to everybody, or goes on with one that was interrupted while Windows was being tested
 * npm run release finish mac     publishes it for the Mac alone, if the Windows tests fail and it cannot wait. Windows stays on the version before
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

/** Waits until the Windows app has passed all its tests, and returns the fingerprint and the size that GitHub gives for its installer. */
async function tested(repo: string, version: string): Promise<{ sha256: string; size: number }> {
  const tag = `v${version}`, commit = run('gh', 'api', `repos/${repo}/commits/${tag}`, '-q', '.sha')
  for (const from = Date.now(); Date.now() - from < 45 * 60_000; await new Promise(r => setTimeout(r, 15_000))) {
    // One answer that does not come is not worth giving up for.
    let job: { status: string; conclusion: string; headSha: string; url: string } | undefined
    try { job = JSON.parse(run('gh', 'run', 'list', '--repo', repo, '--workflow', 'windows.yml', '--event', 'release', '--branch', tag, '--limit', '1', '--json', 'status,conclusion,headSha,url'))[0] } catch { continue }
    if (job?.status !== 'completed') continue
    if (job.conclusion !== 'success' || job.headSha !== commit) throw new Problem(`The Windows app of ${version} did not pass its tests, so nobody has got this version yet: ${job.url}\nRepair it and publish the next version, or publish this one for the Mac alone:  npm run release finish mac`)
    // As JSON, because a file without a label is the usual case, and an empty first column would get lost.
    const file = JSON.parse(run('gh', 'api', `repos/${repo}/releases/tags/${tag}`, '-q', '[.assets[] | select(.name == "OpenDive-Setup.exe") | {label, digest, size}][0]') || 'null') as { label: string | null; digest: string | null; size: number } | null
    if (!file?.digest?.startsWith('sha256:') || /until/.test(file.label ?? '')) throw new Problem(`The installer of ${version} for Windows is missing: ${job.url}`)
    return { sha256: file.digest.slice(7), size: file.size }
  }
  throw new Problem('The Windows tests have not ended after 45 minutes. Look at them on GitHub, then:  npm run release finish')
}
/** Signs the Windows installer here, because the key never leaves this computer, and then gives the version to everybody at once. */
async function finish(repo: string, version: string, own: KeyObject, windows: boolean, dir: string, trial = false) {
  const tag = `v${version}`
  if (windows) {
    console.log(`Version ${version} is prepared for the Mac. Now it is built and tested on a real Windows, which takes about ten minutes. Nobody gets it before that.\nIf you have to stop here, go on later with:  npm run release finish`)
    const { sha256, size } = await tested(repo, version), exe = join(dir, 'OpenDive-Setup.exe'), note = join(dir, 'windows.json')
    run('gh', 'release', 'download', tag, '--repo', repo, '--pattern', 'OpenDive-Setup.exe', '--dir', dir, '--clobber')
    const data = readFileSync(exe)
    if (data.length !== size || createHash('sha256').update(data).digest('hex') !== sha256) throw new Problem('The installer for Windows did not arrive as it was made.')
    writeFileSync(note, JSON.stringify({ version, size, sha256, signature: sign(null, signedWindows(version, size, sha256), own).toString('base64') }))
    run('gh', 'release', 'upload', tag, note, '--repo', repo, '--clobber')
  }
  const files = `https://github.com/${repo}/releases/download/${tag}`
  if (trial) return console.log(`\nVersion ${version} can be tried. Nobody gets it as an update.\n  Mac      ${files}/OpenDive.dmg\n  Windows  ${files}/OpenDive-Setup.exe\nIf it is good, give it to everybody:  npm run release finish\n`)
  run('gh', 'release', 'edit', tag, '--repo', repo, '--prerelease=false', '--latest')
  const link = `https://github.com/${repo}/releases/latest/download`
  // GitHub needs up to two minutes until its links lead to the new version, and each file has its own delay.
  const there = async (file: string) => { try { return ((await fetch(`${link}/${file}`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10_000) })).headers.get('location') ?? '').includes(`/${tag}/`) } catch { return false } }
  for (let wait = 36; wait > 0 && !(await Promise.all(['latest.json', 'OpenDive.dmg', ...(windows ? ['windows.json', 'OpenDive-Setup.exe'] : [])].map(there))).every(Boolean); wait--) await new Promise(r => setTimeout(r, 5000))
  console.log(`\nVersion ${version} is out${windows ? ', for Mac and Windows at the same time' : ' for the Mac'}. The apps of the others look for it every five minutes.\nWhoever does not have the app yet:\n  Mac      ${link}/OpenDive.dmg\n${windows ? `  Windows  ${link}/OpenDive-Setup.exe\n` : ''}`)
}

/** Puts back what was changed here, if the version does not come out. */
let undo = () => {}
const dir = mkdtempSync(join(tmpdir(), 'opendive-release-'))
try { await main() } catch (e) { undo(); console.error(e instanceof Problem ? e.message : e); process.exitCode = 1 } finally { rmSync(dir, { recursive: true, force: true }) }

async function main() {
  const repo = read().updates.from.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases$/)?.[1]
  if (!repo) throw new Problem('"updates.from" in package.json has to look like https://github.com/you/opendive/releases')
  if (!works('gh', 'auth', 'status')) throw new Problem('Sign in to GitHub first: gh auth login')
  if (!works('git', 'remote', 'get-url', 'origin') || !works('gh', 'repo', 'view', repo)) throw new Problem(`This folder is not on GitHub yet. Once:\n\n  git init -b main && git add -A && git commit -m "OpenDive"\n  gh repo create ${repo} --public --source . --push`)
  if (run('gh', 'repo', 'view', repo, '--json', 'visibility', '-q', '.visibility') !== 'PUBLIC') throw new Problem(`${repo} is private, so nobody else could download the updates.`)
  /** Prepared, but not given to anybody yet. Versions that are only kept are pre-releases too, but they have no "latest.json". */
  const halfway = (v: string) => { try { return run('gh', 'release', 'view', `v${v}`, '--repo', repo, '--json', 'isPrerelease,assets', '-q', '.isPrerelease and ([.assets[].name] | index("latest.json") != null)') === 'true' } catch { return false } }
  if (process.argv[2] === 'finish') {
    const v = read().version
    if (!halfway(v)) throw new Problem(`Version ${v} does not wait for anything.`)
    return finish(repo, v, key().own, process.argv[3] !== 'mac', dir)
  }
  if (halfway(read().version) && !process.argv.slice(2).some(w => /^\d/.test(w))) throw new Problem(`Version ${read().version} is prepared, but nobody has got it yet. Give it to everybody:  npm run release finish\nOr leave it as it is and make another one, with a higher number:  npm run release 1.2.3`)
  const open = run('git', 'status', '--porcelain')
  if (open) throw new Problem(`Some changes are not committed yet:\n\n${open}\n\nLook through them, because they become public. Then:  git add -A && git commit -m "What is new"`)

  /** Also a number whose version was taken back or is kept under another one. Whoever has it already would never get a second version of that number. */
  const out = (v: string) => works('gh', 'release', 'view', `v${v}`, '--repo', repo) || works('gh', 'api', `repos/${repo}/git/ref/tags/v${v}`), now = read().version, trial = process.argv.includes('try'), wish = process.argv.slice(2).find(w => w !== 'try')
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
  show('gh', 'release', 'create', `v${version}`, mac.image, pack, mac.zip, latest, '--repo', repo, '--target', run('git', 'rev-parse', 'HEAD'), '--title', `OpenDive ${version}`, '--prerelease', '--latest=false',
    '--notes', `If you already have OpenDive, it updates itself. On Windows it does so from version 1.0.9 on.\n\n**Mac:** download OpenDive.dmg below, open it and drag OpenDive onto Applications. It needs macOS 26 and a Mac with Apple's own processor (M1 or later). The first time, macOS says that it could not check the app, because it is not registered with Apple. Choose "Done", then open System Settings > Privacy & Security, scroll down and choose "Open Anyway".\n\nIf you would rather build it on your own Mac, with [Node.js 24](https://nodejs.org) and Apple's command line tools (\`xcode-select --install\`), run this in the Terminal:\n\n\`\`\`\n${get}\n\`\`\`\n\n**Windows:** download OpenDive-Setup.exe below and open it. Windows warns because the file is not signed: choose "More info", then "Run anyway".`)
  await finish(repo, version, own, true, dir, trial)
}
