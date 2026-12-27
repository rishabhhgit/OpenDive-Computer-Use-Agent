import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createInterface } from 'node:readline'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { empty, placed } from '../engine/computer.ts'
import { Link } from '../windows/app/link.ts'

// The hands and eyes on a real screen of Windows, against a window that writes down what happens to it. It moves the mouse and types, so nobody should use the PC meanwhile.
// node --test test/windows.screen.ts, after "npm run windows" and "dotnet build test/pad -c Release -o windows/dist/pad"
const ROOT = join(import.meta.dirname, '..'), HANDS = join(ROOT, 'windows/dist/hands/opendive-hands.exe'), PAD = join(ROOT, 'windows/dist/pad/opendive-pad.exe'), SHOTS = process.env.OPENDIVE_SHOTS ?? join(ROOT, 'windows/dist/shots')
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
async function until<T>(f: () => T | Promise<T>, what: string, ms = 15_000): Promise<NonNullable<T>> { for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) { const v = await f(); if (v) return v as NonNullable<T> } throw new Error(`Waited too long for ${what}`) }
const only = { skip: process.platform !== 'win32' || !existsSync(HANDS) || !existsSync(PAD) }
type Spots = { text: [number, number]; secret: [number, number]; send: [number, number]; round: [number, number]; sheet: [number, number, number, number] }

const hands = new Link(), events: any[] = [], pad: any[] = [], started: ChildProcess[] = [], b = 'opendive-pad'
let spots: Spots
const begin = (...args: string[]) => { const c = spawn(PAD, args, { stdio: ['pipe', 'pipe', 'inherit'] }); started.push(c); return c }
const last = (event: string) => pad.findLast(m => m.event === event), at = ([x, y]: [number, number]) => ({ x, y }), mice = () => pad.filter(m => m.event !== 'move')
/** One step after everybody has let go of the mouse. */
async function step(op: string, args: object) { await until(async () => (await hands.call<{ ago: number }>('free')).ago > 0.9, 'you to let go'); await hands.call('ready'); await hands.call(op, args, 60_000); await sleep(120) }
const fails = (op: string, args: object) => hands.call(op, args, 60_000).then(() => assert.fail('it went ahead'), (e: Error) => e.message)

before(async () => {
  if (only.skip) return
  mkdirSync(SHOTS, { recursive: true })
  hands.received = m => { events.push(m) }
  hands.start(HANDS, [], process.env, join(SHOTS, 'hands.log'))
  console.log('the screen:', JSON.stringify(await until(() => events.find(e => e.event === 'ready'), 'the hands')))
  createInterface({ input: begin().stdout! }).on('line', l => { const m = JSON.parse(l); pad.push(m); if (m.event === 'ready') spots = m })
  await until(() => spots, 'the window'); await sleep(500)
})
after(() => { for (const c of started) c.stdin!.end(); hands.stop() })

test('it knows the window in front, what is at a point, and what the button there is called', only, async () => {
  assert.equal((await hands.call<any>('limited')).limited, false, 'the connection has no limit')
  const front = await hands.call<any>('target'); assert.deepEqual([front.bundle, front.title], [b, 'Pad'])
  const t = await until(async () => { const r = await hands.call<any>('target', at(spots.send)); return r.label && r }, 'the name of the button'); assert.deepEqual([t.bundle, t.label, t.kind], [b, 'Send', 'button'])
  assert.equal((await hands.call<any>('target', { x: 3, y: 700 })).bundle, 'explorer')
})
test('it sees the screen and reads what can be used, but never a password', only, async () => {
  const r = await hands.call<any>('look', { least: 0, most: 0.5 }), image = Buffer.from(r.image, 'base64')
  writeFileSync(join(SHOTS, 'screen.jpg'), image); assert.ok(image.length > 5000 && image[0] === 0xFF && image[1] === 0xD8); assert.ok(r.width <= 1280 && r.screenWidth >= r.width); assert.equal(r.front.bundle, b)
  console.log(JSON.stringify(r.controls))
  const by = (name: string) => r.controls.find((c: any) => c.name === name)
  assert.equal(by('Send')?.kind, 'button'); assert.equal(by('Round')?.kind, 'checkbox, off'); assert.ok(Math.abs(by('Send').x - spots.send[0]) < 4 && Math.abs(by('Send').y - spots.send[1]) < 4)
  assert.doesNotMatch(JSON.stringify(r.controls), /hunter2/)
  const close = await hands.call<any>('look', { area: [spots.send[0] - 80, spots.send[1] - 40, spots.send[0] + 80, spots.send[1] + 40] }); writeFileSync(join(SHOTS, 'close.jpg'), Buffer.from(close.image, 'base64')); assert.deepEqual([close.width, close.height], [320, 160])
})
test('of two buttons with the same name it knows which is whose, and which words are really there', only, async () => {
  const r = await hands.call<any>('look', { least: 0, most: 0.3 }), calls = placed(r.controls, r.texts, r.scale).filter(c => c.name === 'Call'); console.log(JSON.stringify(r.texts)); assert.deepEqual(calls.map(c => c.beside).sort(), ['Asha', 'Rahul'])
  const asha = r.texts.find((t: any) => t.text === 'Asha'); assert.equal((await hands.call<any>('target', { x: asha.x, y: asha.y })).text, 'Asha'); assert.equal((await hands.call<any>('target', at(spots.send))).text, '')
  await hands.call('resume'); await step('click', { ...at(spots.round), bundle: b }); assert.equal((await hands.call<any>('look', { least: 0, most: 0.3 })).controls.find((c: any) => c.name === 'Round').kind, 'checkbox, on'); await step('click', { ...at(spots.round), bundle: b }); await hands.call('halt')
})
test('a password manager is painted over and says nothing', only, async () => {
  hands.send({ op: 'secrets', secrets: 'opendive-pad' })
  try { const r = await hands.call<any>('look', { least: 0, most: 0.3 }); writeFileSync(join(SHOTS, 'secret.jpg'), Buffer.from(r.image, 'base64')); assert.deepEqual([r.controls, r.texts, r.front.title], [[], [], '']) } finally { hands.send({ op: 'secrets', secrets: 'bitwarden' }) }
})
test('it does nothing before it may, and types exactly what it should', only, async () => {
  assert.equal(await fails('click', { ...at(spots.text), bundle: b }), 'STOPPED')
  await hands.call('resume'); await step('click', { ...at(spots.text), bundle: b })
  const text = 'Hello Asha, नमस्ते दुनिया 😀 “quotes”\nSecond line\tafter a tab, 100 % done. The end of a text that is long enough to come in several pieces.'
  await step('type', { text, bundle: b }); await until(() => last('text')?.text.replaceAll('\r', '') === text, `the text, but it is ${JSON.stringify(last('text')?.text)}`, 3000)
  await step('key', { key: 'ctrl+a', bundle: b }); await step('key', { key: 'delete', bundle: b }); assert.equal(last('text').text, ''); await step('key', { key: '?', bundle: b }); assert.equal(last('text').text, '?')
})
test('clicks, double clicks, right clicks and held keys arrive exactly where they should', only, async () => {
  pad.length = 0; await step('click', { ...at(spots.send), bundle: b }); assert.ok(last('send'))
  const [l, t, r, d] = spots.sheet, c = { x: Math.round((l + r) / 2), y: Math.round((t + d) / 2) }
  pad.length = 0; await step('click', { ...c, bundle: b, count: 2 }); assert.ok(pad.some(m => m.event === 'down' && m.clicks === 2 && m.x === c.x && m.y === c.y), JSON.stringify(mice()))
  await sleep(600); pad.length = 0; await step('click', { ...c, bundle: b, button: 'right', hold: 'ctrl+shift' }); assert.ok(pad.some(m => m.event === 'down' && m.button === 'Right' && /Control/.test(m.held) && /Shift/.test(m.held)), JSON.stringify(mice()))
  pad.length = 0; await step('scroll', { ...c, bundle: b, dy: -9, dx: 0 }); assert.equal(pad.filter(m => m.event === 'wheel').reduce((n, m) => n + m.delta, 0), -360)
  assert.match(await fails('click', { ...c, bundle: 'other' }), /in the way/)
})
test('dragging and drawing are smooth and end where they should', only, async () => {
  const [l, t] = spots.sheet
  pad.length = 0; await step('drag', { x: l + 40, y: t + 40, x2: l + 300, y2: t + 200, bundle: b }); assert.deepEqual([last('down').x, last('up').x, last('up').y], [l + 40, l + 300, t + 200])
  pad.length = 0; const quiet = Date.now(); await until(async () => (await hands.call<{ ago: number }>('free')).ago > 0.9, 'you to let go'); assert.ok(Date.now() - quiet < 300, 'it takes its own mouse for yours'); const from = Date.now(); await step('drag', { x: l + 50, y: t + 50, path: [[l + 50, t + 50], [l + 150, t + 200], [l + 250, t + 50], [l + 350, t + 200]], bundle: b })
  const points = pad.filter(m => m.event === 'move').length; const ms = Date.now() - from; console.log(`a stroke of ${points} points in ${ms} ms`); assert.equal(last('up').x, l + 350); assert.equal(pad.filter(m => m.event === 'down').length, 1); assert.ok(points > ms / 1000 * 40, `${points} points in ${ms} ms`)
})
test('it waits for an app that reacts late, and not long for one that does nothing', only, async () => {
  const [l, t] = spots.sheet, took = async (key: string) => { await step('key', { key, bundle: b }); const from = Date.now(); await hands.call('settle', { least: 0.12, most: 2.5, change: 1.2 }); return Date.now() - from + 120 }
  await step('click', { x: l + 20, y: t + 20, bundle: b }); await sleep(300)
  const late = await took('f9'), never = await took('f8'); console.log(`waited ${late} ms for a change after 700 ms, and ${never} ms for one that never came`); assert.ok(late > 700 && late < 1300 && never < 1700)
  await took('f9')
})
test('it goes on while you use the mouse and keyboard, and stop is quick', only, async () => {
  const [l, t] = spots.sheet, c = { x: l + 200, y: t + 100, bundle: b }, free = () => hands.call<{ ago: number; touched: number; used: boolean }>('free'), empty = async () => { await step('key', { key: 'ctrl+a', bundle: b }); await step('key', { key: 'delete', bundle: b }) }
  // After a task it tidies up its memory, and must go on noticing you.
  await hands.call('halt'); await sleep(400); await hands.call('resume')
  await step('click', { ...at(spots.text), bundle: b }); await empty(); await sleep(300); events.length = 0; await hands.call('look', { least: 0, most: 0.1 }); await free(); const other = begin('you', 'move'); let did = ''; other.stdout!.on('data', d => { did += d }); await until(() => events.some(e => e.event === 'you' && e.used && !e.touched), 'it to notice the mouse', 8000).catch(e => { console.log('it told:', JSON.stringify(events.slice(-20)), '| the other person:', did.trim()); throw e })
  // You have moved the mouse and go on. The click lands where it should, and moving changes nothing on the screen.
  assert.equal((await free()).used, false); pad.length = 0; const from = Date.now(); for (let i = 0; i < 5; i++) setTimeout(() => begin('you', 'move'), i * 200); while (Date.now() - from < 1800) { await hands.call('click', c); await sleep(30) }; await sleep(150)
  const downs = pad.filter(m => m.event === 'down'); assert.ok(events.filter(e => e.event === 'you' && e.used).length > 2, 'the mouse was moving'); assert.ok(downs.length > 4, `${downs.length} clicks`); assert.ok(downs.every(m => m.x === c.x && m.y === c.y), JSON.stringify(mice()))
  // A key of yours in the middle of a text.
  await step('click', { ...at(spots.text), bundle: b }); await until(async () => (await free()).ago > 1, 'quiet'); events.length = 0; const text = 'a'.repeat(1200), typing = step('type', { text, bundle: b }); await sleep(100); begin('you', 'esc'); await typing
  assert.ok(events.some(e => e.event === 'esc')); assert.equal((await free()).used, true); assert.equal((await free()).used, false, 'only once'); await until(() => last('text')?.text === text, 'all of the text', 3000)
  // You go to another app in the middle of a text. The rest of it goes where it belongs.
  await empty(); await hands.call('launch', { bundle: 'explorer' }, 20_000); const { window } = await hands.call<any>('front'); assert.equal((await hands.call<any>('bring', { bundle: b })).ok, true); assert.equal((await hands.call<any>('target')).bundle, b)
  events.length = 0; await until(async () => (await free()).ago > 1, 'quiet'); const more = 'b'.repeat(1200), rest = step('type', { text: more, bundle: b }); await sleep(100); begin('you', 'esc'); await until(() => events.some(e => e.event === 'esc'), 'the key'); await hands.call('raise', { window }); await rest
  await until(() => last('text')?.text === more, `the rest of the text, but there are ${last('text')?.text.length}`, 3000); assert.equal((await hands.call<any>('target')).bundle, b); await hands.call('quit', { bundle: 'explorer' }, 20_000); await hands.call('launch', { bundle: b }, 20_000)
  await empty(); await until(async () => (await free()).ago > 1, 'quiet'); const long = fails('type', { text: 'b'.repeat(4000), bundle: b }); await sleep(250); const halt = Date.now(); await hands.call('halt'); assert.equal(await long, 'STOPPED'); assert.ok(Date.now() - halt < 250, `${Date.now() - halt} ms`); await hands.call('resume')
})
test('its own quick movements are never taken for yours, and yours do not end them', only, async () => {
  const [l, t, r, d] = spots.sheet, free = () => hands.call<{ ago: number; used: boolean }>('free'); await until(async () => (await free()).ago > 1.2, 'quiet')
  hands.send({ op: 'speed', speed: 'fast' }); events.length = 0; const from = Date.now()
  for (let i = 0; i < 8; i++) { await free(); await hands.call(i % 2 ? 'drag' : 'click', { x: i % 4 ? l + 20 : r - 20, y: i % 3 ? t + 20 : d - 20, x2: i % 4 ? r - 30 : l + 30, y2: d - 30, bundle: b }, 20_000) }
  await sleep(250); assert.deepEqual(events.filter(e => e.event === 'you' && e.used), []); assert.ok((await free()).ago > (Date.now() - from) / 1000, 'it takes its own mouse for yours')
  hands.send({ op: 'speed', speed: 'deliberate' }); const line = Array.from({ length: 9 }, (_, i) => [i % 2 ? r - 20 : l + 20, t + 20 + Math.round((d - t - 40) * i / 8)]), stroke = { x: line[0][0], y: line[0][1], path: line, bundle: b }; let over = false
  pad.length = 0; const long = step('drag', stroke).finally(() => { over = true }); await sleep(900); assert.ok(!over, 'the stroke is still going on'); begin('you', 'move'); await long; assert.deepEqual([last('up').x, last('up').y], line.at(-1)); assert.equal(pad.filter(m => m.event === 'down').length, 1)
  // With another main screen its positions are wrong.
  const cut = fails('drag', stroke); await sleep(600); hands.send({ op: 'changed' }); assert.match(await cut, /main screen/); assert.match(await fails('click', { x: l + 20, y: t + 20, bundle: b }), /main screen/); await hands.call('look', { least: 0, most: 0.1 }); await step('click', { x: l + 20, y: t + 20, bundle: b })
  hands.send({ op: 'speed', speed: 'balanced' })
})
test('it finds the apps of this PC, opens them and brings them to the front', only, async () => {
  const names = (await hands.call<any>('names')).names; console.log(names.length, names.slice(0, 40).join(', ')); assert.ok(names.length > 10)
  assert.deepEqual((await hands.call<any>('find', { app: 'File Explorer' })).bundle, 'explorer'); assert.match(await fails('find', { app: 'Nothing like this' }), /There is no app called/)
  const web = await hands.call<any>('browser'); console.log('browser', JSON.stringify(web)); assert.ok(web.bundle)
  const note = await hands.call<any>('find', { app: 'Notepad' }); await hands.call('launch', { bundle: note.bundle }, 20_000); const front = await until(async () => { const f = await hands.call<any>('target'); return f.bundle === note.bundle && f }, 'Notepad', 8000); console.log(JSON.stringify(front))
  await sleep(500); await step('type', { text: 'Written by OpenDive, हिंदी में भी', bundle: note.bundle }); writeFileSync(join(SHOTS, 'notepad.jpg'), Buffer.from((await hands.call<any>('look', { least: 0.2, most: 1 })).image, 'base64'))
  await hands.call('launch', { bundle: b }, 20_000); assert.equal((await hands.call<any>('target')).bundle, b)
})
test('the browser tells when a page is there, and closing it closes all of its windows', only, async () => {
  const s = createServer((q, r) => { r.setHeader('content-type', 'text/html'); setTimeout(() => r.end(`<title>Shop ${q.url!.slice(1)}</title><h1>Shop</h1>`), 400) }).listen(0, '127.0.0.1'); await new Promise(r => s.once('listening', r))
  const { bundle } = await hands.call<any>('browser'), titles: string[] = [], now = async () => { const f = await hands.call<any>('target'); if (f.bundle === bundle && f.title !== titles.at(-1)) titles.push(f.title); return f.bundle === bundle ? f.title as string : '' }
  try {
    await hands.call('launch', { bundle, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/one` }, 20_000); await until(async () => /^Shop one/.test(await now()), 'the page', 20_000)
    await step('key', { key: 'ctrl+t', bundle }); await until(async () => !/^Shop/.test(await now()), 'an empty tab'); await sleep(1500); await now()
    await step('key', { key: 'ctrl+n', bundle }); await sleep(2500); await now(); writeFileSync(join(SHOTS, 'browser.jpg'), Buffer.from((await hands.call<any>('look', { least: 0.2, most: 1 })).image, 'base64'))
    assert.equal((await hands.call<any>('quit', { bundle }, 20_000)).done, true)
  } finally { console.log('titles of the browser:', JSON.stringify(titles)); s.close(); s.closeAllConnections(); await hands.call('launch', { bundle: b }, 20_000) }
  assert.ok(titles.some(t => /^Shop/.test(t)) && titles.filter(t => !/^Shop/.test(t)).every(empty), JSON.stringify(titles.map(t => [t, empty(t)])))
})
test('it closes an app like its own cross does, and says whether it is gone', only, async () => {
  const note = await hands.call<any>('find', { app: 'Notepad' }), front = async () => (await hands.call<any>('target')).bundle, open = async () => { await hands.call('launch', { bundle: note.bundle }, 20_000); await until(async () => await front() === note.bundle, 'Notepad') }
  // Something is written in it, so it asks whether to save that, and is still there.
  await open(); assert.equal((await hands.call<any>('quit', { bundle: note.bundle }, 20_000)).done, false); await step('key', { key: 'alt+n', bundle: note.bundle }); await until(async () => await front() !== note.bundle, 'it to close')
  await open(); assert.equal((await hands.call<any>('quit', { bundle: note.bundle }, 20_000)).done, true); assert.equal((await hands.call<any>('quit', { bundle: note.bundle }, 20_000)).done, true, 'what is not open is closed')
  await hands.call('launch', { bundle: b }, 20_000)
})
// After the test that closes Notepad, so that no unsaved text is left in it.
test('it opens a file in its own app and shows it in its folder', only, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'opendive files हिंदी ')), file = join(dir, 'My résumé, final (2).txt'); writeFileSync(file, 'It has been opened.')
  try {
    const t = await hands.call<any>('opener', { file }), f = await hands.call<any>('opener', { file: dir }); console.log('opens in', JSON.stringify(t)); assert.ok(t.bundle && t.app); assert.equal(f.bundle, 'explorer'); assert.match(await fails('opener', { file: join(dir, 'nothing.txt') }), /not there any more/)
    await hands.call('launch', { bundle: t.bundle, file, usual: true }, 20_000); const front = await until(async () => { const w = await hands.call<any>('target'); return /résumé, final/.test(w.title) && w }, 'the file', 10_000); console.log(JSON.stringify(front)); await hands.call('quit', { bundle: front.bundle }, 20_000)
    await hands.call('launch', { bundle: 'explorer', file, show: true }, 20_000); await until(async () => (await hands.call<any>('target')).bundle === 'explorer', 'its folder', 10_000); await sleep(600); writeFileSync(join(SHOTS, 'file.jpg'), Buffer.from((await hands.call<any>('look', { least: 0.2, most: 1 })).image, 'base64')); await hands.call('quit', { bundle: 'explorer' }, 20_000)
  } finally { await hands.call('launch', { bundle: b }, 20_000); await sleep(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) }
})
test('the page that is open in the settings of Windows is known', only, async t => {
  const s = await hands.call<any>('find', { app: 'Settings' }).catch(() => null)
  if (!s) return t.skip('This Windows has no settings app')
  spawn('cmd', ['/c', 'start', 'ms-settings:privacy-microphone'], { stdio: 'ignore' })
  const f = await until(async () => { const r = await hands.call<any>('target'); return /immersivecontrolpanel|systemsettings/.test(r.bundle) && r }, 'the settings', 12_000).catch(() => null)
  if (!f) return t.skip('The settings do not open here')
  await sleep(1500); const page = await hands.call<any>('target'); console.log(JSON.stringify(page)); writeFileSync(join(SHOTS, 'settings.jpg'), Buffer.from((await hands.call<any>('look', { least: 0.2, most: 1 })).image, 'base64')); assert.match(page.title, /privacy|microphone/i)
})
