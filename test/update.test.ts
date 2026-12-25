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
/** An engine as it is installed, with its version next to it. */
async function app(f: (m: Mac, states: () => string[], last: () => any) => Promise<void>) {
  const engine = join(dir, `engine-${++count}`)
  cpSync(join(import.meta.dirname, '../engine'), engine, { recursive: true })
  writeFileSync(join(engine, 'package.json'), JSON.stringify({ type: 'module', version: '1.0.0', updates: { from, key: mine.publicKey.export({ format: 'der', type: 'spki' }).toString('base64') } }))
  const m = await new Mac({}, engine).start(), all = () => m.told.filter(t => t.op === 'update')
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
