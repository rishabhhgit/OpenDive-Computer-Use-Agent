import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newer, signed } from '../engine/update.ts'
import { Mac, sleep, until } from './helper.ts'

const how = { skip: process.platform !== 'darwin' && 'only the Mac app updates itself this way' }
const dir = mkdtempSync(join(tmpdir(), 'opendive-update-')), mine = generateKeyPairSync('ed25519'), other = generateKeyPairSync('ed25519')
/** What the page with the versions answers, and what was asked for. */
const page = new Map<string, Buffer | number>(), asked: string[] = []
/** How long it takes to answer. */
let slow = 0
const server = createServer(async (q, r) => { asked.push(q.url!); const a = page.get(q.url!) ?? 404; if (slow) await sleep(slow); if (typeof a === 'number') { r.statusCode = a; r.end() } else r.end(a) })
let from = '', count = 0
before(async () => { await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok)); from = `http://127.0.0.1:${(server.address() as AddressInfo).port}` })
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }) })

/** Puts a version on the page. Its build script is a small stand-in. */
function publish(version: string, { key = mine.privateKey as KeyObject, says = version, build = '' } = {}) {
  const at = join(dir, `pack-${++count}`), scripts = join(at, 'opendive/scripts'), file = join(at, 'opendive.tar.gz')
  mkdirSync(scripts, { recursive: true })
  writeFileSync(join(at, 'opendive/package.json'), '{ "type": "module" }')
  writeFileSync(join(scripts, 'app.ts'), `import { mkdirSync, writeFileSync } from 'node:fs'
    const [what, dir] = process.argv.slice(2)
    if (what === 'prepare') { ${build || `mkdirSync(dir + '/OpenDive.app'); writeFileSync(dir + '/ready', '${version}')`} }
    if (what === 'swap') writeFileSync(process.env.OPENDIVE_DATA + '/swapped', '${version}')`)
  execFileSync('/usr/bin/tar', ['-czf', file, '-C', at, 'opendive'])
  const data = readFileSync(file), sha256 = createHash('sha256').update(data).digest('hex')
  page.set(`/download/v${says}/opendive.tar.gz`, data)
  page.set('/latest/download/latest.json', Buffer.from(JSON.stringify({ version: says, sha256, signature: sign(null, signed(version, sha256), key).toString('base64') })))
}
/** A finished app, as small as macOS takes it. When it is opened it writes down its version. */
function finished(at: string, version: string) {
  const inside = join(at, 'OpenDive.app/Contents'), says = join(at, 'opened')
  mkdirSync(join(inside, 'MacOS'), { recursive: true }); mkdirSync(join(inside, 'Resources/engine'), { recursive: true })
  writeFileSync(join(inside, 'Info.plist'), `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>local.opendive-update-test</string><key>CFBundleExecutable</key><string>run</string><key>CFBundlePackageType</key><string>APPL</string><key>LSUIElement</key><true/></dict></plist>`)
  writeFileSync(join(inside, 'MacOS/run'), `#!/bin/sh\necho ${version} > "$(dirname "$0")/../../../opened"\n`, { mode: 0o755 })
  cpSync(join(import.meta.dirname, '../engine/swap.ts'), join(inside, 'Resources/engine/swap.ts')); writeFileSync(join(inside, 'Resources/version'), version)
  execFileSync('/usr/bin/codesign', ['-s', '-', '--force', join(at, 'OpenDive.app')], { stdio: 'ignore' })
  return { app: join(at, 'OpenDive.app'), says }
}
/** Puts a finished app on the page, next to the source. */
function publishWhole(version: string, { key = mine.privateKey as KeyObject, change = false } = {}) {
  publish(version)
  const at = join(dir, `whole-${++count}`), { app } = finished(at, version), zip = join(at, 'OpenDive-mac.zip')
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip])
  const data = readFileSync(zip), sha256 = createHash('sha256').update(data).digest('hex')
  page.set(`/download/v${version}/OpenDive-mac.zip`, change ? Buffer.concat([data, Buffer.from('x')]) : data)
  page.set('/latest/download/latest.json', Buffer.from(JSON.stringify({ ...JSON.parse(String(page.get('/latest/download/latest.json'))), app: { sha256, signature: sign(null, signed(version, sha256, true), key).toString('base64') } })))
}
/** An engine as it is installed, with its version next to it. `whole`: the app it lies in, if that came from the disk image. */
async function app(f: (m: Mac, states: () => string[], last: () => any) => Promise<void>, whole = '') {
  const engine = join(dir, `engine-${++count}`)
  cpSync(join(import.meta.dirname, '../engine'), engine, { recursive: true })
  writeFileSync(join(engine, 'package.json'), JSON.stringify({ type: 'module', version: '1.0.0', updates: { from, key: mine.publicKey.export({ format: 'der', type: 'spki' }).toString('base64') }, ...(whole && { whole: true }) }))
  const m = await new Mac(whole ? { OPENDIVE_APP: whole } : {}, engine).start(), all = () => m.told.filter(t => t.op === 'update')
  try { await f(m, () => all().map(t => t.state), () => all().at(-1)) } finally { await m.close() }
}
const press = (m: Mac, what: string) => m.event({ event: 'update', do: what })

test('versions are compared as numbers', () => {
  assert.ok(newer('1.10.0', '1.9.0')); assert.ok(newer('2.0.0', '1.99.99')); assert.ok(!newer('1.0.0', '1.0.0')); assert.ok(!newer('1.0.9', '1.0.10'))
})
test('a new version comes by itself, waits for the restart, and is still there after the app was quit', how, async () => {
  page.clear(); publish('1.1.0')
  await app(async (m, states, last) => {
    await until(() => last()?.state === 'ready', 'the update'); assert.equal(last().version, '1.1.0')
    assert.deepEqual(states(), ['idle', 'getting', 'ready'])
    const loads = asked.filter(u => u.endsWith('.gz')).length
    m.told = []; await m.restart(); await until(() => states().includes('ready'), 'the update after a restart'); await sleep(200)
    assert.equal(asked.filter(u => u.endsWith('.gz')).length, loads, 'it is not downloaded a second time')
    assert.ok(!existsSync(join(m.dir, 'swapped')), 'nothing is replaced before you press the button')
    press(m, 'restart'); await until(() => last().state === 'restarting', 'the restart')
    // It has to go on when the app and its engine are gone.
    await m.end(); await until(() => existsSync(join(m.dir, 'swapped')), 'the new version'); assert.equal(readFileSync(join(m.dir, 'swapped'), 'utf8'), '1.1.0')
  })
})
test('nothing is taken that is not signed by the maker, not newer, or changed on the way', how, async () => {
  const refused = async (why: RegExp) => app(async (m, states, last) => {
    await until(() => states().length, 'the start'); await sleep(150); press(m, 'check'); await until(() => last().state === 'error', 'the refusal')
    assert.match(last().text, why); assert.ok(!existsSync(join(m.dir, 'update/OpenDive.app'))); press(m, 'restart'); await sleep(150); assert.ok(!existsSync(join(m.dir, 'swapped')))
  })
  page.clear(); publish('1.1.0', { key: other.privateKey }); await refused(/not signed by the maker/)
  // An old version that calls itself a new one.
  page.clear(); publish('0.9.0', { says: '1.2.0' }); await refused(/not signed by the maker/)
  page.clear(); publish('1.1.0'); page.set('/download/v1.1.0/opendive.tar.gz', Buffer.from('something else')); await refused(/did not arrive complete/)
  for (const v of ['1.0.0', '0.9.0']) { page.clear(); publish(v); await app(async (m, states, last) => { press(m, 'check'); await until(() => last()?.state === 'current', v); assert.ok(!states().includes('getting')) }) }
})
test('an app from the disk image takes the finished app, and only a real one', how, async () => {
  const has = finished(join(dir, 'installed'), '1.0.0').app
  page.clear(); publishWhole('1.1.0')
  await app(async (m, states, last) => {
    await until(() => last()?.state === 'ready', 'the update'); assert.deepEqual(states(), ['idle', 'getting', 'ready'])
    assert.equal(readFileSync(join(m.dir, 'update/OpenDive.app/Contents/Resources/version'), 'utf8'), '1.1.0'); assert.ok(!existsSync(join(m.dir, 'update/source'))); assert.equal(readFileSync(join(has, 'Contents/Resources/version'), 'utf8'), '1.0.0', 'nothing changes before you press')
  }, has)
  const refused = (why: RegExp, where = has) => app(async (m, _, last) => { await until(() => last(), 'the start'); await sleep(150); press(m, 'check'); await until(() => last().state === 'error', 'the refusal'); assert.match(last().text, why); assert.ok(!existsSync(join(m.dir, 'update/ready'))) }, where)
  page.clear(); publishWhole('1.1.0', { key: other.privateKey }); await refused(/not signed by the maker/)
  page.clear(); publishWhole('1.1.0', { change: true }); await refused(/did not arrive complete/)
  // The signature of the source does not count for the app, and one that was never moved into its place cannot replace itself.
  page.clear(); publish('1.1.0'); await refused(/cannot be read/)
  page.clear(); publishWhole('1.1.0'); await refused(/Move OpenDive into the Applications folder/, '/private/var/folders/x/AppTranslocation/1/d/OpenDive.app')
})
test('the finished app takes the place of the old one, and if it cannot, the old one stays', how, async () => {
  const at = join(dir, 'swap'), one = finished(at, '1.0.0'), staged = join(at, 'update'), two = finished(staged, '1.1.0').app, version = () => readFileSync(join(one.app, 'Contents/Resources/version'), 'utf8')
  const gone = execFileSync('/bin/sh', ['-c', 'echo $$'], { encoding: 'utf8' }).trim(), swap = (d: string) => execFileSync(process.execPath, [join(import.meta.dirname, '../engine/swap.ts'), one.app, d, gone], { stdio: 'pipe' })
  swap(staged); assert.equal(version(), '1.1.0'); assert.ok(!existsSync(two) && !existsSync(staged), 'nothing is left over'); await until(() => existsSync(one.says) && readFileSync(one.says, 'utf8').trim() === '1.1.0', 'it to open')
  mkdirSync(staged); swap(staged); assert.equal(version(), '1.1.0', 'without a new one the old one is still there')
})
test('a press while it is already looking is answered too', how, async () => {
  page.clear(); page.set('/latest/download/latest.json', 500); slow = 600
  try {
    await app(async (m, states, last) => { await until(() => states().includes('idle'), 'the start'); press(m, 'check'); await until(() => last().state === 'error', 'the answer'); assert.deepEqual(states(), ['idle', 'checking', 'error']) })
    page.clear(); await app(async (m, states, last) => { await until(() => states().includes('idle'), 'the start'); press(m, 'check'); await until(() => last().state === 'current', 'the answer') })
    // The same for the restart: it does not wait for the page, and what the page says afterwards changes nothing any more.
    slow = 0; publish('1.1.0')
    await app(async (m, states, last) => {
      await until(() => last()?.state === 'ready', 'the update'); m.told = []; slow = 600; await m.restart(); publish('1.2.0')
      await until(() => last()?.state === 'ready', 'the update after a restart'); press(m, 'restart'); press(m, 'restart')
      await until(() => existsSync(join(m.dir, 'swapped')), 'the new version'); await sleep(900); assert.equal(readFileSync(join(m.dir, 'swapped'), 'utf8'), '1.1.0'); assert.deepEqual(states(), ['ready', 'restarting'])
    })
  } finally { slow = 0 }
})
test('without a connection or a finished build the app goes on as it is, and says so only when asked', how, async () => {
  page.clear(); page.set('/latest/download/latest.json', 500); asked.length = 0
  await app(async (m, states, last) => {
    await until(() => states().length && asked.length, 'the start'); await sleep(400); assert.deepEqual(states(), ['idle'])
    press(m, 'check'); await until(() => last().state === 'error', 'the message'); assert.match(last().text, /cannot be reached/)
    page.clear(); press(m, 'check'); await until(() => last().state === 'current', 'no version published yet')
    publish('1.1.0', { build: `console.error('error: no such module'); process.exit(1)` }); press(m, 'check'); await until(() => last().state === 'error', 'the failed build')
    assert.match(last().text, /1\.1\.0 could not be built/); assert.match(m.errors, /no such module/)
    page.clear(); publish('1.1.1'); press(m, 'check'); await until(() => last().state === 'ready', 'the repaired version'); assert.equal(last().version, '1.1.1')
  })
})
