import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { have, NEMOTRON, path } from '../engine/ears/fetch.ts'
import { Link } from '../windows/app/link.ts'

// The finished app on a real screen of Windows, with a made-up AI, used with the mouse and keyboard like a person would. Nobody should use the PC meanwhile.
// node --test test/windows.app.ts, after "npm run windows"
const ROOT = join(import.meta.dirname, '..'), APP = process.env.OPENDIVE_APP ?? join(ROOT, 'windows/dist/out/win-unpacked/OpenDive.exe'), HANDS = join(ROOT, 'windows/dist/hands/opendive-hands.exe'), SHOTS = process.env.OPENDIVE_SHOTS ?? join(ROOT, 'windows/dist/shots'), PORT = 9333
const only = { skip: process.platform !== 'win32' || !existsSync(APP) }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms)), dir = mkdtempSync(join(tmpdir(), 'opendive-app-')), hands = new Link()
async function until<T>(f: () => T | Promise<T>, what: string, ms = 15_000): Promise<NonNullable<T>> { for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) { const v = await f(); if (v) return v as NonNullable<T> } throw new Error(`Waited too long for ${what}`) }

/** Runs a program and waits for it, but never for long. PowerShell 7 leaves a list of modules that the older one stumbles over. */
function go(file: string, ...args: string[]) { const r = spawnSync(file, args, { encoding: 'utf8', timeout: 20_000, env: { ...process.env, PSModulePath: undefined } }); if (r.error) throw new Error(`${args.join(' ').slice(0, 90)}: ${r.error.message}`); return (r.stdout ?? '').trim() }
const ask = (what: string) => go('powershell', '-NoProfile', '-NonInteractive', '-Command', what)
/** The running parts of the app that is tested, and the program of the made-up AI: their name, their own memory in MB, and their number. */
function parts() {
  const all = ask("([wmisearcher]\"SELECT ProcessId, CommandLine, PrivatePageCount FROM Win32_Process WHERE Name='OpenDive.exe' OR Name='opendive-hands.exe' OR (Name='node.exe' AND CommandLine LIKE '%test_bin%')\").Get() | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId, [math]::Round($_.PrivatePageCount / 1MB), ($_.CommandLine -replace '\\s+', ' ') }").split(/\r?\n/).filter(Boolean)
  return all.map(l => { const [pid, mb, ...rest] = l.split(' '), c = rest.join(' '); return { pid: Number(pid), mb: Number(mb), name: /test.bin/.test(c) ? 'the AI' : /opendive-hands/.test(c) ? 'hands' : /engine/.test(c) && !/--type/.test(c) ? 'engine' : /sub-type=(?:\w+\.)*(\w+)/.exec(c)?.[1] ?? /--type=([\w-]+)/.exec(c)?.[1] ?? 'app' } })
}
const names = (l: { name: string; mb: number }[]) => l.map(p => `${p.name} ${p.mb}`).join(', ')

/** The speech model, if it was fetched before. */
const MODELS = process.env.OPENDIVE_MODELS ?? '', hears = MODELS && have(MODELS, NEMOTRON), SAYS = 'Open the calendar and show me tomorrow.', sound = join(dir, 'voice.wav')
/** What the microphone hears: a second of silence, a voice of Windows, and silence again. */
function record() {
  const raw = join(dir, 'raw.wav')
  ask(`Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono); $s.SetOutputToWaveFile('${raw}', $f); $s.Speak('${SAYS}'); $s.Dispose()`)
  const w = readFileSync(raw), pcm = w.subarray(w.indexOf('data') + 8), all = Buffer.concat([Buffer.alloc(32_000), pcm, Buffer.alloc(32_000 * 8)]), head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + all.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(16_000, 24); head.writeUInt32LE(32_000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(all.length, 40)
  writeFileSync(sound, Buffer.concat([head, all]))
}

/** A page of the running app. */
class Page {
  private ws: WebSocket; private seq = 0; private gone = false; private waits = new Map<number, (m: any) => void>(); errors: string[] = []
  constructor(ws: WebSocket) { this.ws = ws; ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.method === 'Runtime.exceptionThrown') this.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); this.waits.get(m.id)?.(m) }; ws.onclose = () => { this.gone = true; for (const w of this.waits.values()) w(null) } }
  static async open(name: string) {
    const url = await until(async () => { try { return ((await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()) as any[]).find(p => p.url.includes(name))?.webSocketDebuggerUrl as string } catch { return '' } }, name, 40_000), ws = new WebSocket(url)
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
    const p = new Page(ws); await p.call('Runtime.enable'); return p
  }
  /** A page that is gone or frozen should be known at once, and not only when the whole test takes too long. */
  call(method: string, params = {}) {
    const id = ++this.seq
    return new Promise<any>((ok, no) => {
      if (this.gone) return no(new Error('The app is gone.'))
      const late = setTimeout(() => { this.waits.delete(id); no(new Error('The page does not answer.')) }, 12_000)
      this.waits.set(id, m => { clearTimeout(late); this.waits.delete(id); if (m) ok(m.result); else no(new Error('The app is gone.')) }); this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async run<T>(f: (...a: any[]) => T, ...a: unknown[]): Promise<T> { const r = await this.call('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'The page failed'); return r.result.value }
  text() { return this.run(() => document.body.innerText.replace(/\s+/g, ' ')) }
  /** The middle of something on the page, in real pixels of the screen. */
  async spot(css: string) { return until(() => this.run((css: string) => { const e = document.querySelector(css), r = e?.getBoundingClientRect(), k = devicePixelRatio; return r && r.width ? { x: Math.round((screenX + r.left + r.width / 2) * k), y: Math.round((screenY + r.top + r.height / 2) * k) } : null }, css), css) }
}
let bar: Page, desk: Page, app: ReturnType<typeof spawn>, ending = false
/** What the screen looks like now. */
async function shot(name: string) { writeFileSync(join(SHOTS, `${name}.jpg`), Buffer.from((await hands.call<any>('look', { least: 0, most: 0.05 })).image, 'base64')) }
/** Moves the mouse there and clicks, like a hand. */
async function click(p: { x: number; y: number }, bundle = 'opendive') { go(PAD, 'at', String(p.x), String(p.y)); await sleep(120); void bundle }
const PAD = join(ROOT, 'windows/dist/pad/opendive-pad.exe'), type = (text: string) => go(PAD, 'write', text)

before(async () => {
  if (only.skip) return
  mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(dir, 'settings.json'), JSON.stringify({ access: 'full' }))
  hands.start(HANDS, [], process.env, join(SHOTS, 'hands2.log')); await until(() => hands.running, 'the hands')
  if (hears) { mkdirSync(join(dir, 'models')); copyFileSync(path(MODELS, NEMOTRON), path(join(dir, 'models'), NEMOTRON)); record() }
  app = spawn(APP, [`--remote-debugging-port=${PORT}`, ...(hears ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${sound}%noloop`] : [])], { env: { ...process.env, PATH: [join(ROOT, 'test/bin'), process.env.PATH].join(delimiter), OPENDIVE_ONLY_PATH: '1', OPENDIVE_DATA: dir, OPENDIVE_REVIEW_SECONDS: '3' }, stdio: ['ignore', openSync(join(SHOTS, 'app.log'), 'w'), openSync(join(SHOTS, 'app-errors.log'), 'w')] })
  app.on('exit', (code, signal) => { if (!ending) console.log(`the app ended by itself: ${code} ${signal ?? ''}`) })
  bar = await Page.open('bar.html'); desk = await Page.open('desk.html')
}, { timeout: 90_000 })
after(async () => {
  if (only.skip) return
  // What the parts of the app have to say, if it is gone or something is missing.
  const say = (why: string) => { console.log(why); for (const f of ['app.log', 'app-errors.log']) console.log(`--- ${f}\n${readFileSync(join(SHOTS, f), 'utf8').slice(-3000)}`); for (const f of ['engine.log', 'hands.log', 'ears.log']) if (existsSync(join(dir, f))) console.log(`--- ${f}\n${readFileSync(join(dir, f), 'utf8').slice(-2000)}`); console.log('running:', names(parts())) }
  if (app.exitCode !== null || app.signalCode) say('The app was gone before the end.'); else await bar?.text().catch(e => say(String(e)))
  ending = true
  // Ended the hard way and in the middle of a task, as in a crash. None of its parts may stay, and not the program of the AI either.
  await bar?.run(() => (window as any).opendive.send('typed', 'HANG')).then(() => until(() => parts().some(p => p.name === 'the AI'), 'the AI', 8000)).catch(e => { console.log(String(e)) })
  app.kill(); hands.stop(); let left = parts()
  for (const end = Date.now() + 12_000; left.length && Date.now() < end; left = parts()) await sleep(700)
  if (left.length) { console.log('still running after the end of the app:', names(left)); for (const p of left) try { process.kill(p.pid) } catch { /* it has ended meanwhile */ } }
  await sleep(1500); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } catch { /* a file is still open */ }
  assert.equal(names(left), '', 'nothing of the app stays')
}, { timeout: 60_000 })

test('the logo comes out at the top of the screen', only, async () => {
  await until(async () => /What should I do/.test(await bar.text()), 'the logo', 30_000); await sleep(1800); await shot('app-1-logo')
  console.log('the screen:', await bar.run(() => `${Math.round(screen.width * devicePixelRatio)} by ${Math.round(screen.height * devicePixelRatio)}, everything at ${Math.round(devicePixelRatio * 100)} %`))
  assert.deepEqual(bar.errors, []); assert.deepEqual(desk.errors, [])
})
test('the button for the settings can be seen, stays while the mouse goes to it, and opens them', only, async () => {
  const gear = () => bar.run(() => { const e = document.querySelector('.gear')!, r = e.getBoundingClientRect(); return { on: e.classList.contains('on'), whole: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight, beside: r.right <= document.querySelector('.head')!.getBoundingClientRect().left + 1 } })
  const to = await bar.spot('.gear')
  for (const css of ['.head', '.words']) {
    const from = await bar.spot(css); go(PAD, 'to', String(from.x), String(from.y)); await until(async () => (await gear()).on, 'the button'); await sleep(400); assert.deepEqual(await gear(), { on: true, whole: true, beside: true })
    for (let i = 1; i <= 8; i++) { go(PAD, 'to', String(Math.round(from.x + (to.x - from.x) * i / 8)), String(Math.round(from.y + (to.y - from.y) * i / 8))); assert.ok((await gear()).on, `it is gone after ${i} of 8 steps from ${css}`) }
    await sleep(900); assert.ok((await gear()).on, 'it stays as long as the mouse is on it')
  }
  await shot('app-1-settings-button'); await click(await bar.spot('.gear')); await until(async () => /How carefully it thinks/.test(await desk.text()), 'the settings'); await sleep(700); await click(await desk.spot('button[title="Close the window"]')); await sleep(400)
  go(PAD, 'to', String(to.x), String(to.y + 400)); await until(async () => !(await gear()).on, 'it to go')
})
test('a click counts, however quickly it comes after the mouse, and from wherever', only, async () => {
  const lost: string[] = []; let all = 0
  // What happens on the page, in case one gets lost.
  await bar.run(() => { const w = window as any, note = (what: string) => { w.seen.push(`${Math.round(performance.now() - w.since)} ${what}`) }; w.seen = []; w.since = 0; for (const e of ['pointerdown', 'pointerup', 'click', 'pointercancel']) document.addEventListener(e, x => note(`${e} on ${(x.target as Element).className || (x.target as Element).tagName}`), true); document.addEventListener('pointerleave', () => note('leave')); addEventListener('focus', () => note('focus')); addEventListener('blur', () => note('blur')); new MutationObserver(l => { for (const m of l) { for (const n of m.addedNodes) if ((n as Element).tagName === 'TEXTAREA') note('field'); for (const n of m.removedNodes) if ((n as Element).tagName === 'TEXTAREA') note('no field') } }).observe(document.body, { childList: true, subtree: true }) })
  for (const [wait, times] of [[80, 2], [30, 4], [0, 6]]) for (const [from, x, y] of [['below', 0, 500], ['far away', -9999, 650]] as const) for (let i = 0; i < times; i++) {
    const words = await bar.spot('.words'); go(PAD, 'to', String(Math.max(10, words.x + x)), String(words.y + y)); await sleep(550); all++; await bar.run(() => { const w = window as any; w.seen = []; w.since = performance.now() })
    go(PAD, 'at', String(words.x), String(words.y), String(wait))
    try { await until(() => bar.run(() => !!document.querySelector('textarea')), 'the field', 600) } catch { lost.push(`${from}, ${wait} ms: ${await bar.run(() => (window as any).seen.join(', ') || 'nothing arrived')}`) }
    await bar.run(() => (window as any).opendive.send('escape', 'writing')); await until(() => bar.run(() => !document.querySelector('textarea')), 'it to close', 3000); await sleep(450)
  }
  console.log(`quick clicks: ${lost.length} of ${all} lost ${JSON.stringify(lost)}`); assert.deepEqual(lost, [])
  // Going past it, or stopping before it, is not a click on it.
  const words = await bar.spot('.words'); go(PAD, 'to', String(words.x), String(words.y + 300)); await sleep(500); go(PAD, 'at', String(words.x), String(words.y + 60), '200'); await sleep(500); assert.ok(!await bar.run(() => !!document.querySelector('textarea')), 'a click below it goes to the app behind')
})
test('clicks beside it go to the app behind, and clicks on it do not', only, async () => {
  // With the pointer on the logo or its bar, the sheet has to take clicks. So it goes somewhere else first.
  const words = await bar.spot('.words'); go(PAD, 'to', String(words.x), String(words.y + 500)); await sleep(400); const under = await hands.call<any>('target', { x: words.x, y: words.y + 400 }); assert.notEqual(under.bundle, 'opendive', 'the sheet of glass lets clicks through')
  await click(words); await until(() => bar.run(() => !!document.querySelector('textarea')), 'the field after a click on the words'); await sleep(500); type('hello from windows'); await sleep(200); await shot('app-2-typing')
  assert.equal(await bar.run(() => document.querySelector('textarea')?.value), 'hello from windows')
})
test('what you type is done, and its answer opens a card', only, async () => {
  type('\n'); await until(() => bar.run(() => !!document.querySelector('.card')), 'the answer'); await sleep(900); await shot('app-3-answer'); assert.match(await bar.text(), /hello from windows/)
  await click(await bar.spot('.card button[title=Close]')); await until(() => bar.run(() => !document.querySelector('.card:not(.gone)')), 'the card to close')
})
test('it can be taken and moved, smoothly', only, async () => {
  const from = await bar.spot('.head'), was = await bar.run(() => document.querySelector('.head')!.getBoundingClientRect().x)
  await bar.run(() => { const w = window as any; w.times = []; const f = (t: number) => { w.times.push(t); if (w.times.length < 400) requestAnimationFrame(f) }; requestAnimationFrame(f) })
  go(PAD, 'drag', String(from.x), String(from.y), String(from.x - 260), String(from.y + 180)); await sleep(300); await shot('app-4-moved')
  const now = await bar.run(() => document.querySelector('.head')!.getBoundingClientRect().x), times = await bar.run(() => (window as any).times as number[]), gaps = times.slice(1).map((t, i) => t - times[i])
  console.log(`moved ${Math.round(now - was)} points, ${gaps.length} pictures, longest ${Math.max(...gaps).toFixed(0)} ms`); assert.ok(now - was < -100, `${now - was}`)
  await bar.run(() => (window as any).opendive.send('home')); await sleep(600)
})
test('the window opens, moves, scrolls and closes', only, async () => {
  await bar.run(() => (window as any).opendive.send('page', 'home')); await sleep(1500); await shot('app-5-window')
  for (const [i, tab] of ['Accounts', 'Pet and look', 'Settings'].entries()) { await click(await desk.spot(`.tabs button[title="${tab}"]`)); await sleep(900); await shot(`app-6-${i + 1}-${tab.toLowerCase().replaceAll(' ', '-')}`) }
  assert.match(await desk.text(), /Brings it from any app/)
  const down = await desk.run(() => { const p = document.querySelector('.page:not(.gone)')!; p.scrollTop = 9999; return p.scrollTop }); assert.ok(down > 0, 'it scrolls')
  await click(await desk.spot('button[title="Close the window"]')); await sleep(400); assert.equal((await hands.call<any>('target')).bundle === 'opendive', false)
})
test('while it works the agent does not see it, and its clicks go through it', only, async () => {
  await click(await bar.spot('.words')); await until(() => bar.run(() => !!document.querySelector('textarea')), 'the field'); await sleep(400); type('HANG\n'); await until(async () => /Stop/.test(await bar.run(() => document.querySelector('.bar')?.innerHTML ?? '')), 'the task'); await sleep(700); await shot('app-7-working-hidden')
  await bar.run(() => (window as any).opendive.send('stop')); await sleep(900); await shot('app-8-stopped')
})
test('what you say is understood on this PC and done', { ...only, skip: only.skip || !hears ? 'Only with the speech model' : false }, async () => {
  const from = Date.now(); await bar.run(() => (window as any).opendive.send('mic', 'on')); await until(() => bar.run(() => /Listening|Got it/.test(document.body.innerText)), 'it to listen'); await shot('app-9-listening')
  await until(() => bar.run(() => !!document.querySelector('.card .blocks')), 'the answer to what was said', 40_000).catch(async e => { const log = join(dir, 'ears.log'); console.log('the bar says:', await bar.text(), '| errors:', bar.errors.join(' '), '| ears.log:', existsSync(log) ? readFileSync(log, 'utf8').slice(-1500) : 'none'); await shot('app-10-not-heard'); throw e }); await sleep(600); await shot('app-10-heard')
  const said = await bar.run(() => document.querySelector('.card .blocks')!.textContent!); console.log(`heard after ${((Date.now() - from) / 1000).toFixed(1)} s: ${said}`)
  assert.match(said, /open the calendar and show me tomorrow/i); await bar.run(() => (window as any).opendive.send('mic', 'off'))
})
test('it costs little, at rest and while it works', only, async () => {
  console.log('at rest, memory of each part in MB:', names(parts()))
  const now = () => { const [cpu, mb] = ask("$p = Get-Process OpenDive, opendive-hands -ErrorAction SilentlyContinue; ($p | Measure-Object CPU -Sum).Sum; ($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB").split(/\s+/).map(Number); return { cpu, mb, at: Date.now() } }
  const cost = async (when: string) => { const a = now(); await sleep(8000); const z = now(); console.log(`${when}: ${((z.cpu - a.cpu) / ((z.at - a.at) / 1000) * 100).toFixed(1)} % of one core, ${Math.round(z.mb)} MB`) }
  for (const pet of ['otter', '']) { await bar.run((pet: string) => (window as any).opendive.send('me', { pet }), pet); await sleep(2500); await cost(`at rest ${pet ? 'with' : 'without'} a pet`) }
  await bar.run(() => { const send = (window as any).opendive.send; send('me', { pet: 'otter' }); send('typed', 'HANG') }); await until(async () => /Stop/.test(await bar.run(() => document.querySelector('.bar')?.innerHTML ?? '')), 'the task'); await sleep(1500); await cost('at work with a pet')
  await bar.run(() => (window as any).opendive.send('stop')); await sleep(600)
})
test('a page that crashes comes back by itself', only, async () => {
  void bar.call('Page.crash').catch(() => {}); await sleep(1500); bar = await Page.open('bar.html'); await until(async () => /What should I do/.test(await bar.text()), 'the logo after a crash'); await sleep(500)
  assert.ok(await bar.run(() => document.getElementById('body')!.classList.contains('up')))
})
test('the shortcut hides it and brings it back', only, async () => {
  go(PAD, 'shortcut'); await until(() => bar.run(() => !document.getElementById('body')!.classList.contains('up')), 'it to hide'); go(PAD, 'shortcut'); await until(() => bar.run(() => document.getElementById('body')!.classList.contains('up')), 'it to come back')
})
