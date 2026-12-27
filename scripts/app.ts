import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, setPriority } from 'node:os'
import { delimiter, join } from 'node:path'

/**
 * Makes the Mac app from the `native` folder and puts it into the user's Applications folder. It is compiled on this Mac, so there is no downloaded program to trust.
 * npm start: build if needed and open. npm run stop: quit it. npm run remove: delete the app and its data.
 * The app itself uses "prepare" and "swap" of a newer version to update itself, see engine/update.ts.
 */
const NAME = 'OpenDive', ID = 'local.opendive'
const ROOT = join(import.meta.dirname, '..'), ART = join(ROOT, 'art'), HOME = process.env.OPENDIVE_INSTALL ?? homedir()
const APP = join(HOME, 'Applications', `${NAME}.app`), DATA = join(HOME, 'Library/Application Support', NAME)
/** The version, and where newer ones come from. */
const { version: VERSION, updates: UPDATES } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string; updates?: { from: string; key: string } }
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${ID}</string>
<key>CFBundleName</key><string>${NAME}</string>
<key>CFBundleDisplayName</key><string>${NAME}</string>
<key>CFBundleExecutable</key><string>${NAME}</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${VERSION}</string>
<key>CFBundleVersion</key><string>${VERSION}</string>
<key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
<key>LSMinimumSystemVersion</key><string>26.0</string>
<key>NSHumanReadableCopyright</key><string>MIT licence. OpenDive contributors.</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSDesktopFolderUsageDescription</key><string>So that it can find and open the files you ask for.</string>
<key>NSDocumentsFolderUsageDescription</key><string>So that it can find and open the files you ask for.</string>
<key>NSDownloadsFolderUsageDescription</key><string>So that it can find and open the files you ask for.</string>
<key>NSMicrophoneUsageDescription</key><string>It listens while you tell it what to do. Speech is turned into text on this Mac.</string>
</dict></plist>
`
class Problem extends Error {}
const run = (cmd: string, args: string[], timeout = 60_000) => new Promise<{ code: number; out: string; err: string }>(ok => {
  execFile(cmd, args, { timeout, maxBuffer: 1 << 26 }, (e, out, err) => ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out, err: err || (e?.message ?? '') }))
})
const swift = (dir: string) => readdirSync(dir).filter(f => f.endsWith('.swift')).sort().map(f => join(dir, f))

/**
 * What the app is signed with: a certificate that this Mac makes for itself the first time.
 * macOS ties its permissions to the signature. With the same certificate they last when the app changes, and you allow everything only once.
 * It lies in a keychain of its own next to the app's data. Your other keychains are not touched, and nothing is told to trust it.
 */
const SIGNER = `${NAME} on this Mac`
async function certificate(dir = join(DATA, 'signing'), signer = SIGNER, keep = false): Promise<string[]> {
  const chain = join(dir, 'signing.keychain'), word = join(dir, 'password'), at = (f: string) => join(dir, f)
  const must = async (cmd: string, ...args: string[]) => { const r = await run(cmd, args); if (r.code) throw new Error(r.err) }
  // One that cannot be used any more is made anew. But never the one that others know the app by: `keep`.
  for (const fresh of !existsSync(at('ready')) ? [true] : keep ? [false] : [false, true]) try {
    if (fresh) {
      rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true, mode: 0o700 })
      const secret = randomBytes(24).toString('hex')
      writeFileSync(word, secret, { mode: 0o600 })
      writeFileSync(at('cert.cnf'), `[req]\ndistinguished_name = dn\nx509_extensions = ext\nprompt = no\n[dn]\nCN = ${signer}\n[ext]\nbasicConstraints = critical,CA:false\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = critical,codeSigning\n`)
      // The openssl of macOS, because the keychain cannot read what newer ones write.
      await must('/usr/bin/openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '7300', '-config', at('cert.cnf'), '-keyout', at('key.pem'), '-out', at('cert.pem'))
      await must('/usr/bin/openssl', 'pkcs12', '-export', '-inkey', at('key.pem'), '-in', at('cert.pem'), '-out', at('both.p12'), '-passout', `file:${word}`)
      await must('security', 'create-keychain', '-p', secret, chain)
      await must('security', 'set-keychain-settings', chain)
      await must('security', 'unlock-keychain', '-p', secret, chain)
      await must('security', 'import', at('both.p12'), '-k', chain, '-P', secret, '-T', '/usr/bin/codesign')
      await must('security', 'set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', secret, chain)
      for (const f of ['key.pem', 'cert.pem', 'both.p12', 'cert.cnf']) rmSync(at(f), { force: true })
      writeFileSync(at('ready'), '')
    }
    // It is locked after a restart of the Mac. Signing would then ask for its password in a window.
    await must('security', 'unlock-keychain', '-p', readFileSync(word, 'utf8'), chain)
    return ['-s', signer, '--keychain', chain]
  } catch (e) { if (keep) throw new Problem(`The certificate in ${dir} cannot be used. Put your copy of that folder there. With another one, everybody would have to allow the app everything again.\n${e}`); rmSync(at('ready'), { force: true }) }
  return ['-s', '-']
}
/** Whom macOS takes an app for. */
const rule = async (app: string) => existsSync(app) ? (await run('codesign', ['-d', '-r-', app])).out.trim() : ''

/** Builds the app into `dir`, without installing it. Without a certificate the signature fits only this one build. */
async function compile(dir: string, signer = ['-s', '-'], more: { target?: string[]; add?(inside: string): void } = {}) {
  const inside = join(dir, `${NAME}.app/Contents`), set = join(dir, 'icon.iconset')
  for (const d of [join(inside, 'MacOS'), join(inside, 'Resources'), set]) mkdirSync(d, { recursive: true })
  writeFileSync(join(inside, 'Info.plist'), PLIST)
  cpSync(ART, join(inside, 'Resources/art'), { recursive: true })
  const base = ['-swift-version', '5', '-parse-as-library'], drawer = join(dir, 'drawer')
  const [app] = await Promise.all([
    run('swiftc', [...base, ...more.target ?? [], '-O', ...swift(join(ROOT, 'native')), '-o', join(inside, 'MacOS', NAME)], 400_000),
    run('swiftc', [...base, join(ROOT, 'scripts/icon.swift'), join(ROOT, 'native/Figure.swift'), '-o', drawer], 200_000).then(() => run(drawer, [ART, set])).then(() => run('iconutil', ['-c', 'icns', set, '-o', join(inside, 'Resources/icon.icns')])),
  ])
  if (app.code) throw new Problem(`The app could not be built. It needs Apple's command line tools: xcode-select --install${app.err.includes('error:') ? `\n${app.err.slice(app.err.indexOf('error:')).slice(0, 600)}` : ''}`)
  more.add?.(inside)
  // The hardened runtime keeps other programs from loading their code into the app and using its permissions. It then has to say that it uses the microphone.
  const rights = join(dir, 'rights.plist')
  writeFileSync(rights, '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>com.apple.security.device.audio-input</key><true/></dict></plist>\n')
  const s = await run('codesign', ['--force', '--options', 'runtime', '--entitlements', rights, ...signer, join(dir, `${NAME}.app`)])
  if (s.code) throw new Problem(`The app could not be signed: ${s.err.trim()}`)
}
/** What the app is made from. It is only built again when this changes. */
function source() {
  const h = createHash('sha256').update(PLIST).update('own certificate')
  for (const f of [...swift(join(ROOT, 'native')), join(ROOT, 'scripts/icon.swift'), ...readdirSync(ART).sort().map(f => join(ART, f))]) h.update(readFileSync(f))
  return h.digest('hex')
}
/** Whatever the program in the app is called. Its name was another one at first. */
const PROGRAM = `${join(APP, 'Contents/MacOS')}/`.replaceAll('.', '\\.')
const running = async () => (await run('pgrep', ['-f', PROGRAM])).code === 0
async function stop() {
  if (!(await running())) return
  await run('pkill', ['-f', PROGRAM])
  for (let i = 0; i < 40 && await running(); i++) await new Promise(r => setTimeout(r, 100))
}
/** Makes macOS forget what the app was allowed to do. It only knows apps that are in its list, so the app is put there first. */
async function forget() {
  if (HOME !== homedir() || !existsSync(APP)) return false
  await run('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', APP])
  return (await run('tccutil', ['reset', 'All', ID])).code === 0
}
/** Puts a finished app in the place of the old one. If that fails, the old one stays. */
async function place(next: string) {
  await stop()
  const was = await rule(APP), is = await rule(next), old = join(DATA, `old-${process.pid}.app`)
  if (existsSync(APP)) renameSync(APP, old)
  try { renameSync(next, APP) } catch (e) { if (existsSync(old)) renameSync(old, APP); throw e }
  rmSync(old, { recursive: true, force: true })
  // Permissions given to an app with another signature would look allowed but not work.
  if (was !== is) { await forget(); if (was) console.log('The app has a new signature, so macOS asks for its permissions once more.') }
  writeFileSync(join(DATA, 'built'), source())
}
/** Whether version `a` is newer than `b`. */
const newer = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0
/** The version that is installed. It may have updated itself since this folder was downloaded. */
function installed(): string {
  try { return existsSync(APP) ? JSON.parse(readFileSync(join(DATA, 'engine/package.json'), 'utf8')).version ?? '' : '' } catch { return '' }
}
async function install() {
  if (process.platform !== 'darwin' || Number((await run('sw_vers', ['-productVersion'])).out.split('.')[0]) < 26) throw new Problem('It needs a Mac with macOS 26 or later.')
  const has = installed()
  if (newer(has, VERSION)) return console.log(`Version ${has} is installed. This folder has the older ${VERSION}, so the app stays as it is.`)
  mkdirSync(DATA, { recursive: true, mode: 0o700 }); mkdirSync(join(HOME, 'Applications'), { recursive: true })
  const mark = join(DATA, 'built'), want = source()
  if (!existsSync(APP) || !existsSync(mark) || readFileSync(mark, 'utf8') !== want) {
    console.log('Building the app. This takes about a minute and happens once.')
    const tmp = join(DATA, `build-${process.pid}`)
    try {
      await compile(tmp, await certificate())
      await place(join(tmp, `${NAME}.app`))
    } finally { rmSync(tmp, { recursive: true, force: true }) }
  }
  await engine()
}
async function engine() {
  // The engine lies next to the app's data. On the Desktop, macOS would ask whether the app may read that folder.
  const engine = join(DATA, 'engine'), fresh = `${engine}-new`
  rmSync(fresh, { recursive: true, force: true })
  cpSync(join(ROOT, 'engine'), fresh, { recursive: true })
  writeFileSync(join(fresh, 'package.json'), `${JSON.stringify({ type: 'module', version: VERSION, updates: UPDATES }, null, 2)}\n`)
  const same = existsSync(engine) && (await run('diff', ['-r', engine, fresh])).code === 0
  // Apps opened from the Finder do not get the PATH of the terminal, so the folders that matter are noted here. Folders of single versions would be gone after an update.
  const path = (process.env.PATH ?? '').split(delimiter).filter((d, i, all) => d.startsWith('/') && all.indexOf(d) === i && !/\/(node_modules|Cellar)\//.test(d) && (/^\/(usr\/)?s?bin$/.test(d) || ['node', 'claude', 'codex', 'agy'].some(p => existsSync(join(d, p))))).join(delimiter)
  const config = JSON.stringify({ engine: join(engine, 'main.ts'), env: { PATH: path } }, null, 2), at = join(DATA, 'app.json')
  const changed = !same || !existsSync(at) || readFileSync(at, 'utf8') !== config
  if (changed) { await stop(); rmSync(engine, { recursive: true, force: true }); renameSync(fresh, engine); writeFileSync(at, config, { mode: 0o600 }) } else rmSync(fresh, { recursive: true, force: true })
}
/**
 * The app for the disk image, see scripts/dmg.ts. It has the engine and Node inside, so nothing else is needed, and it runs on every Mac with Apple's own processor from macOS 26 on.
 * It is signed with a certificate of the maker and not of one Mac. macOS ties its permissions to it, so they last when the app updates itself.
 */
async function whole(dir: string, node: string) {
  await compile(dir, await certificate(join(homedir(), '.config/opendive/mac'), NAME, true), {
    target: ['-target', 'arm64-apple-macosx26.0'],
    add(inside) {
      mkdirSync(join(inside, 'Helpers')); cpSync(node, join(inside, 'Helpers/node'))
      cpSync(join(ROOT, 'engine'), join(inside, 'Resources/engine'), { recursive: true, filter: f => !f.endsWith('.DS_Store') })
      writeFileSync(join(inside, 'Resources/engine/package.json'), `${JSON.stringify({ type: 'module', version: VERSION, updates: UPDATES, whole: true }, null, 2)}\n`)
    },
  })
}
/** Builds this version next to the running app, which goes on meanwhile. */
async function prepare(dir: string) {
  // Whatever you are doing on the Mac comes first.
  setPriority(10)
  const tmp = join(dir, 'build')
  try { await compile(tmp, await certificate()); renameSync(join(tmp, `${NAME}.app`), join(dir, `${NAME}.app`)) } finally { rmSync(tmp, { recursive: true, force: true }) }
  writeFileSync(join(dir, 'ready'), VERSION)
}
/** "Restart to Update" was pressed. The app is just quitting, and whatever happens here, it opens again. */
async function swap(dir: string) {
  for (let i = 0; i < 50 && await running(); i++) await new Promise(r => setTimeout(r, 100))
  try { await place(join(dir, `${NAME}.app`)); await engine() }
  finally {
    rmSync(dir, { recursive: true, force: true })
    if (HOME === homedir()) await run('open', [APP])
  }
}

const what = process.argv[2] ?? 'open'
try {
  if (what === 'build') await compile(process.argv[3])
  else if (what === 'whole') await whole(process.argv[3], process.argv[4])
  else if (what === 'install') await install()
  else if (what === 'prepare') await prepare(process.argv[3])
  else if (what === 'swap') await swap(process.argv[3])
  else if (what === 'open') {
    await install()
    const o = await run('open', [APP])
    if (o.code) throw new Problem(`The app could not be opened: ${o.err.trim()}`)
    console.log(`${NAME} is open. Next time, open it from Spotlight or your Applications folder, and keep it in the Dock if you like.`)
  } else if (what === 'stop') { await stop(); console.log('Stopped.') }
  else if (what === 'remove') {
    await stop()
    const forgotten = await forget()
    for (const p of [APP, DATA]) rmSync(p, { recursive: true, force: true })
    if (HOME === homedir()) await run('defaults', ['delete', ID])
    console.log(forgotten ? 'Removed the app, its settings and its permissions.' : `Removed the app and its settings. If ${NAME} is still listed in System Settings > Privacy & Security, remove it there.`)
  } else throw new Problem(`There is no command "${what}". Use open, stop or remove.`)
} catch (e) { console.error(e instanceof Problem ? e.message : e); process.exitCode = 1 }
