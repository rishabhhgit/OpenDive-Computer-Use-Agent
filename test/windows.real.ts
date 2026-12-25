import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ask, running, settings, sleep, stop, until } from './windows.drive.ts'

// What everybody has: the published app, installed from GitHub, gets the version that has just come out, over the internet and by itself. Nothing is made up here.
// OPENDIVE_APP=<the installed OpenDive.exe> OPENDIVE_NEXT=1.0.10 node --test test/windows.real.ts
const APP = process.env.OPENDIVE_APP ?? '', NEXT = process.env.OPENDIVE_NEXT ?? '', PORT = 9345
const only = { skip: (process.platform !== 'win32' || !existsSync(APP) || !NEXT) && 'needs a published version, installed on Windows' }
const version = () => ask(`(Get-Item '${APP}').VersionInfo.ProductVersion`).replace(/^(\d+\.\d+\.\d+)\.0$/, '$1')

test('the published version finds the new one by itself, and one press puts it in place', only, async () => {
  stop(); await sleep(1500)
  const was = version(), from = Date.now(), after = () => `${Math.round((Date.now() - from) / 1000)} s`, data = join(process.env.LOCALAPPDATA!, 'OpenDive'), keep = join(data, 'kept by the test.txt')
  assert.match(was, /^\d+\.\d+\.\d+$/); mkdirSync(data, { recursive: true }); writeFileSync(keep, 'still here')
  try {
    const { press, text } = await settings(APP, PORT)
    // There is nothing newer. Then it says so when it is asked, and changes nothing.
    if (was === NEXT) { await press('Check for Updates'); await until(async () => /This is the newest one/.test(await text()), 'the answer', 60_000); assert.equal(version(), was); return }
    // Nobody presses "Check for Updates". It looks when it starts and every five minutes, and GitHub needs up to two minutes until its link leads to a new version.
    await until(async () => (await text()).includes(`${NEXT} is ready`), 'the new version', 540_000); console.log(`${was} has downloaded ${NEXT} after ${after()}`)
    assert.equal(version(), was, 'nothing changes before the press')
    const before = running(); assert.ok(before.length); assert.ok(await press('Restart to Update'))
    await until(() => !before.some(p => running().includes(p)), 'the old one to end', 60_000)
    await until(() => existsSync(APP) && version() === NEXT, 'the new one to be installed', 120_000)
    await until(() => running().length > 1, 'it to open by itself', 60_000); console.log(`${NEXT} is open after ${after()}`)
    assert.equal(readFileSync(keep, 'utf8'), 'still here')
    // And the new one works and knows that it is the newest.
    await sleep(3000); stop(); await sleep(1500); const now = await settings(APP, PORT)
    assert.ok((await now.text()).includes(`Version ${NEXT}`)); await now.press('Check for Updates'); await until(async () => /This is the newest one/.test(await now.text()), 'the answer', 60_000)
  } finally { stop(); await sleep(1000); rmSync(keep, { force: true }) }
})
