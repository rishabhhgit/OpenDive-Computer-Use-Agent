import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signed } from '../windows/app/signed.ts'
import { running, settings, sleep, stop, until } from './windows.drive.ts'

// The installed app updates itself on a real Windows. It is told that a newer version is on this computer, which is its own installer again.
// OPENDIVE_APP=<the installed OpenDive.exe> node --test test/windows.update.ts, after "npm run windows" and the installer
const APP = process.env.OPENDIVE_APP ?? '', SETUP = join(import.meta.dirname, '../windows/dist/out/OpenDive-Setup.exe'), ASAR = join(dirname(APP), 'resources/app.asar'), PORT = 9344, NEXT = '99.0.0'
const only = { skip: (process.platform !== 'win32' || !existsSync(APP) || !existsSync(SETUP)) && 'needs the installed app on Windows' }
const sha = (d: Buffer) => createHash('sha256').update(d).digest('hex')

test('it finds a newer version, and after one press it is there again by itself, with everything it had', only, async () => {
  stop(); await sleep(1500)
  const was = readFileSync(ASAR), mine = generateKeyPairSync('ed25519'), setup = readFileSync(SETUP), sha256 = sha(setup), { from, key } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')).updates as { from: string; key: string }
  // Only the address and the key inside the installed app are others, each as long as the real one, so that nothing else moves.
  const start = 'http://127.0.0.1:48754/', here = start + 'x'.repeat(from.length - start.length), own = mine.publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
  assert.equal(own.length, key.length); assert.ok(was.includes(from) && was.includes(key), 'the app knows where updates come from')
  const other = Buffer.from(was); for (const [a, b] of [[from, here], [key, own]]) for (let i = other.indexOf(a); i >= 0; i = other.indexOf(a, i + 1)) other.write(b, i)
  writeFileSync(ASAR, other)
  const path = new URL(here).pathname, note = JSON.stringify({ version: NEXT, size: setup.length, sha256, signature: sign(null, signed(NEXT, setup.length, sha256), mine.privateKey).toString('base64') }), asked: string[] = []
  const server = createServer((q, r) => { asked.push(q.url!); if (q.url === `${path}/latest/download/windows.json`) r.end(note); else if (q.url === `${path}/download/v${NEXT}/OpenDive-Setup.exe`) { r.setHeader('content-length', setup.length); createReadStream(SETUP).pipe(r) } else { r.statusCode = 404; r.end() } })
  await new Promise<void>(ok => server.listen(48754, '127.0.0.1', ok))
  const data = join(process.env.LOCALAPPDATA!, 'OpenDive'), keep = join(data, 'kept by the test.txt'), log = mkdtempSync(join(tmpdir(), 'opendive-update-'))
  mkdirSync(data, { recursive: true }); writeFileSync(keep, 'still here')
  try {
    const { press, text } = await settings(APP, PORT)
    await until(async () => await press('Check for Updates') || /is ready|Getting/.test(await text()), 'the button', 15_000)
    await until(async () => new RegExp(`${NEXT.replaceAll('.', '\\.')} is ready`).test(await text()), 'the download', 90_000)
    assert.ok(asked.some(a => a.endsWith('.exe'))); assert.equal(sha(readFileSync(ASAR)), sha(other), 'nothing changes before the press')
    const before = running(); assert.ok(before.length)
    assert.ok(await press('Restart to Update'))
    await until(() => !before.some(p => running().includes(p)), 'the old one to end', 60_000)
    // The installer has put the real files back, so the address and the key are the real ones again.
    await until(() => { try { return statSync(ASAR).size === was.length && sha(readFileSync(ASAR)) === sha(was) } catch { return false } }, 'the new one to be installed', 120_000)
    await until(() => running().length > 1, 'it to open by itself', 60_000)
    assert.equal(readFileSync(keep, 'utf8'), 'still here')
  } finally {
    console.log('asked for:', asked.join(' ')); server.close(); server.closeAllConnections()
    await sleep(3000); stop(); await sleep(1000)
    for (const d of [keep, log]) rmSync(d, { recursive: true, force: true })
    if (existsSync(dirname(ASAR)) && !(existsSync(ASAR) && sha(readFileSync(ASAR)) === sha(was))) writeFileSync(ASAR, was)
  }
})
