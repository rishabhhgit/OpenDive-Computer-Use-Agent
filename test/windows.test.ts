import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fetchFile, have } from '../engine/ears/fetch.ts'
import { finder, open as openEar, recites, understand, type Ear } from '../engine/ears/open.ts'
import { astray, foreign } from '../engine/ears/which.ts'
import { isOpen, isStop } from '../engine/speech.ts'
import { readLines } from '../engine/util.ts'
import { Listener, type Said } from '../windows/app/listen.ts'
import { Newer, start } from '../windows/app/newer.ts'
import { signed } from '../windows/app/signed.ts'
import { soon } from '../windows/app/soon.ts'
import { Panel, personal, prefs, type Prefs, type World } from '../windows/app/panel.ts'
import { card, phase, type Board } from '../windows/ui/board.ts'
import { Mac, sleep, until } from './helper.ts'

// The Windows version, as far as it can be tested on any computer: the engine as it is on Windows, and what the app does with the real engine behind it.
// What happens on a real screen of Windows is tested by windows.screen.ts, which runs only there.
const WIN = { OPENDIVE_PLATFORM: 'win32' }

/** Runs a little program with the engine's Windows side. */
function run(code: string, env: Record<string, string> = {}): any {
  const dir = mkdtempSync(join(tmpdir(), 'opendive-win-'))
  try { return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code.replaceAll('@/', new URL('../engine/', import.meta.url).href)], { env: { ...process.env, ...WIN, OPENDIVE_DATA: dir, ...env }, encoding: 'utf8' })) } finally { rmSync(dir, { recursive: true, force: true }) }
}

test('shortcuts, protected apps and dangerous keys are those of Windows', () => {
  const r = run(`import * as l from '@/limits.ts'; const t = (bundle, title = '', label = '', app = bundle) => ({ app, bundle, title, label })
    const k = f => { try { return f() } catch (e) { return e.message } }
    console.log(JSON.stringify({
      keys: ['Ctrl+S', 'cmd+s', 'shift+control+k', 'windows+left', 'del', 'enter', 'esc', 'option+f4'].map(l.keys),
      leaves: ['alt+tab', 'ctrl+escape', 'ctrl+shift+escape', 'win+r', 'win+l', 'win+left', 'ctrl+alt+delete', 'alt+space', 'ctrl+tab', 'alt+f4', 'ctrl+w'].map(x => [x, l.leaves(l.keys(x))]),
      hold: [k(() => l.modifiers('shift+cmd')), k(() => l.modifiers('win'))],
      never: [t('bitwarden'), t('1password'), t('keepassxc'), t('consent'), t('microsoft.sechealthui_8wekyb3d8bbwe'), t('opendive'), t('windows.immersivecontrolpanel_cw5n1h2txyewy', 'Settings: Privacy & security'), t('')].map(x => !!l.refusal(x)),
      fine: [t('chrome', 'Bank'), t('explorer'), t('winword'), t('windows.immersivecontrolpanel_cw5n1h2txyewy', 'Settings: Bluetooth & devices'), t('cursor'), t('microsoft.windowsterminal_8wekyb3d8bbwe')].map(x => l.refusal(x)),
      asks: ['cmd', 'powershell', 'microsoft.windowsterminal_8wekyb3d8bbwe', 'code', 'regedit', 'windows.immersivecontrolpanel_cw5n1h2txyewy', 'claude_pzs8sxrjxfjjc', 'chrome', 'winword', 'explorer'].map(x => l.canRunCommands(t(x))),
      chats: [t('5319275a.whatsappdesktop_cv1g1gvanyjgm'), t('msteams_8wekyb3d8bbwe'), t('slack'), t('msedge', 'WhatsApp'), t('msedge', 'News')].map(l.isChat),
      doubt: [['ctrl+return', 'olk'], ['alt+s', 'outlook'], ['delete', 'explorer'], ['shift+delete', 'winword'], ['return', 'cmd'], ['return', 'slack'], ['return', 'winword'], ['ctrl+s', 'winword'], ['delete', 'winword']].map(([x, b]) => !!l.doubt(x, t(b))),
      risky: ['Empty Recycle Bin', 'End task', 'Delete', 'New folder'].map(x => l.risky(t('explorer', '', x))),
    }))`)
  assert.deepEqual(r.keys, ['ctrl+s', 'ctrl+s', 'ctrl+shift+k', 'win+left', 'delete', 'return', 'escape', 'alt+f4'])
  assert.deepEqual(r.leaves.filter(([, x]: [string, boolean]) => x).map(([k]: [string]) => k), ['alt+tab', 'ctrl+escape', 'ctrl+shift+escape', 'win+r', 'win+l', 'ctrl+alt+delete', 'alt+space'])
  assert.deepEqual(r.hold, ['ctrl+shift', 'Hold can be ctrl, shift or alt.'])
  assert.ok(r.never.every(Boolean), JSON.stringify(r.never)); assert.ok(r.fine.every((x: unknown) => x === null), JSON.stringify(r.fine))
  assert.deepEqual(r.asks, [true, true, true, true, true, true, true, false, false, false])
  assert.deepEqual(r.chats, [true, true, true, true, false]); assert.deepEqual(r.doubt, [true, true, true, true, true, true, false, false, false]); assert.deepEqual(r.risky, [true, true, true, false])
})

test('what the user and the AI read is about Windows, and nothing of it about a Mac', () => {
  const r = run(`import { rules } from '@/rules.ts'; import { SHORTCUTS } from '@/session.ts'; import { EXPECTED } from '@/speech.ts'; import { serve } from '@/tools.ts'; import * as a from '@/accounts.ts'
    const url = await serve(), tools = await (await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })).text()
    console.log(JSON.stringify({ rules: rules(), tools, SHORTCUTS, EXPECTED, list: a.list(), programs: a.PROGRAMS })); process.exit(0)`)
  for (const [name, text] of Object.entries({ rules: r.rules, tools: r.tools, list: JSON.stringify(r.list) })) assert.doesNotMatch(text, /\bMac\b|macOS|Finder|Safari|System Settings|cmd\+|Terminal\b/, name)
  assert.match(r.rules, /on their Windows PC/); assert.match(r.rules, /press ctrl\+n/); assert.match(r.rules, /File Explorer/)
  assert.deepEqual(r.SHORTCUTS, ['ctrl+space', 'ctrl+alt+space', 'ctrl+shift+space', 'ctrl+shift+k']); assert.ok(!r.EXPECTED.includes('Finder'))
  for (const p of Object.values(r.programs) as any[]) assert.match(p.installer[2], /^https:\/\/[^ ]+\/install\.ps1$/)
})

test('programs that npm installed on Windows are found behind their batch files', t => {
  // A program for this test can only be a script, and Windows does not start those by themselves.
  if (process.platform === 'win32') return t.skip('Only where scripts can be programs')
  const dir = mkdtempSync(join(tmpdir(), 'opendive-npm-')), npm = join(dir, 'npm'), exe = (f: string, text = '#!/bin/sh\necho "$0 $@"\n') => { mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, text); chmodSync(f, 0o755) }
  try {
    exe(join(npm, 'node_modules/@openai/codex/bin/codex.js'), 'console.log("codex", ...process.argv.slice(2))'); exe(join(npm, 'node_modules/tool/bin/tool.exe')); exe(join(dir, 'node/node.exe'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`)
    const shim = (run: string) => `@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\n${run}\r\n`
    exe(join(npm, 'codex.cmd'), shim('IF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*'))
    exe(join(npm, 'tool.cmd'), shim('"%dp0%\\node_modules\\tool\\bin\\tool.exe"   %*')); exe(join(npm, 'broken.cmd'), shim('"%dp0%\\node_modules\\gone\\gone.exe" %*'))
    const r = run(`import { cleanEnv, launch, onPath } from '@/util.ts'; const say = (c, ...a) => new Promise(ok => { let o = ''; const p = launch(c, a); p.stdout.on('data', d => o += d); p.on('close', () => ok(o.trim())); p.on('error', e => ok(e.code)) })
      console.log(JSON.stringify([await say('codex', 'login', 'a b "c"'), await say('tool', 'x'), onPath('codex'), onPath('broken'), onPath('nothing'), 'PSModulePath' in cleanEnv()]))`, { PATH: [npm, join(dir, 'node'), '/usr/bin', '/bin'].join(delimiter), OPENDIVE_ONLY_PATH: '1', PSModulePath: 'the modules of PowerShell 7' })
    assert.equal(r[0], 'codex login a b "c"'); assert.match(r[1], /tool\.exe x$/); assert.deepEqual(r.slice(2), [true, false, false, false])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('with the Windows engine a task runs, and its keys and questions are right', async () => {
  const m = await new Mac(WIN).start()
  try {
    m.type('open my mail'); await until(() => m.ask?.ask === 'access', 'the question'); assert.match(m.ask.title, /your PC\?/); assert.match(JSON.stringify(m.ask.choices), /Windows settings/)
    await m.access('full'); await m.reset(); m.screen = { app: 'Mail', bundle: 'olk' }; await m.task()
    assert.match((await m.act({ do: 'key', key: 'cmd+s' })).text, /1 of 1 step done/); assert.equal(m.actions.at(-1).key, 'ctrl+s')
    assert.match((await m.act({ do: 'key', key: 'win+r' })).text, /leaves the current app/)
    m.actions = []; await m.act({ do: 'key', key: 'ctrl+enter' }); assert.deepEqual(m.actions.map(a => a.op), ['review', 'key'])
    m.screen = { app: 'OpenDive', bundle: 'opendive' }; assert.match((await m.act({ do: 'click', x: 10, y: 10 })).text, /may not control OpenDive/)
  } finally { await m.close() }
})

// ---------- the app ----------
interface Tab { screen: any; done: any[]; hands: string[]; pages: any[]; b: Board; saved: Prefs | null; close(): Promise<void>; panel: Panel; at: { ago: number; used: boolean }; keys: boolean; window: { on: boolean; using: boolean }; mic: boolean; ears: string[] }
/** The app with the real engine and a made-up AI. Everything around it is played by the test, and notes what it is told. */
async function open(o: { access?: string; prefs?: object; env?: Record<string, string> } = {}): Promise<Tab> {
  const dir = mkdtempSync(join(tmpdir(), 'opendive-app-'))
  mkdirSync(join(dir, 'home'))
  if (o.access !== 'none') writeFileSync(join(dir, 'settings.json'), JSON.stringify({ access: o.access ?? 'full' }))
  let child: ReturnType<typeof spawn> | null = null
  const t: Tab = { screen: { app: 'Notepad', bundle: 'notepad', title: 'Note', controls: [] }, done: [], hands: [], pages: [], saved: null, at: { ago: 5, used: false }, keys: false, window: { on: false, using: false }, mic: true, ears: [], get b() { return t.panel.b }, panel: null as unknown as Panel, async close() { t.panel.close(); child?.stdin!.end(); await until(() => child!.exitCode !== null || child!.signalCode, 'the engine to end'); rmSync(dir, { recursive: true, force: true }) } }
  const w: World = {
    engine: m => { child?.stdin!.write(`${JSON.stringify(m)}\n`) },
    begin() {
      child = spawn(process.execPath, [join(import.meta.dirname, '../engine/main.ts')], { env: { ...process.env, ...WIN, PATH: [join(import.meta.dirname, 'bin'), process.env.PATH].join(delimiter), OPENDIVE_DATA: dir, OPENDIVE_ONLY_PATH: '1', HOME: join(dir, 'home'), OPENDIVE_REVIEW_SECONDS: '0.3', OPENDIVE_WAIT_SECONDS: '1', ...o.env }, stdio: ['pipe', 'pipe', 'inherit'] })
      readLines(child.stdout!, l => void t.panel.received(JSON.parse(l)))
    },
    hands: {
      send: m => { t.hands.push(m.op) },
      async call(op, a = {}) {
        if (op === 'free') return t.at
        if (op === 'look') return { image: 'anBn', width: 1280, height: 720, screenWidth: 1920, screenHeight: 1080, front: { app: t.screen.app, bundle: t.screen.bundle, title: t.screen.title }, controls: t.screen.controls }
        if (op === 'target') return { ...t.screen, label: t.screen.label ?? '', kind: 'button' }
        if (op === 'settle') return {}
        await sleep(t.screen.slow ?? 0); t.done.push({ op, ...a }); return {}
      },
    },
    pages: m => { t.pages.push(m) },
    bar: { show() {}, keys: on => { t.keys = on; t.panel.keys(on) }, focused: () => t.keys, through: on => { t.hands.push(on ? 'through' : 'solid') }, hidden: on => { t.hands.push(on ? 'hidden' : 'seen') }, home() {}, spot() {} },
    desk: { visible: () => t.window.on, using: () => t.window.on && t.window.using, show() { const f = !t.window.on; t.window = { on: true, using: true }; return f }, away() { t.window = { on: false, using: false } }, close() { if (t.window.on) { t.window = { on: false, using: false }; t.panel.windowClosed() } }, small() {}, carry() {} },
    ears: { start: () => { t.ears.push('start') }, stop: () => { t.ears.push('stop') }, forget: () => { t.ears.push('forget') }, unsent: () => '', talking: () => false, listenFor: w => { t.ears.push(...Object.keys(w)) }, review: on => { t.ears.push(on ? 'review' : 'no review') }, load() {}, names() {}, twice() {} },
    page: (x, y) => ({ x: x / 1.5, y: y / 1.5 }), mic: () => t.mic, open: what => { t.hands.push(`open ${what}`) }, update: { look: asked => { t.hands.push(asked ? 'look for a newer one' : 'look') }, restart: () => { t.hands.push('restart to update') } }, copy() {}, shortcut: () => true, tray() {}, menu() {}, save: p => { t.saved = p }, quit() {},
  }
  t.panel = new Panel(w, prefs(o.prefs)); t.panel.start()
  await until(() => t.b.connected && t.b.accounts.every(a => a.state !== 'checking'), 'the engine')
  return t
}
const idle = (t: Tab) => until(() => !['running', 'waiting'].includes(t.b.status), 'the end')
let t: Tab
before(async () => { t = await open() }); after(() => t.close())

test('typed: it shows what it does and the answer', async () => {
  t.panel.pressed('typed', 'hello there'); await until(() => t.b.reply, 'the answer'); await idle(t)
  assert.equal(phase(t.b), 'idle'); assert.equal(card(t.b), 'answer')
  assert.ok(t.pages.some(p => p.play === 'cheer'))
  t.panel.pressed('dismiss'); assert.equal(t.b.reply, '')
})
test('what you say or type is never kept and never shown again', async () => {
  t.panel.pressed('mic', 'on'); assert.equal(phase(t.b), 'listening'); assert.equal(t.ears.at(-1), 'start'); t.pages.length = 0
  t.panel.heard({ hearing: true }); t.panel.heard({ final: 'zebra ki photo dikhao' }); assert.ok(t.b.heard)
  await until(() => t.b.reply, 'the answer'); await idle(t)
  // The made-up AI repeats the task in its answer, which a real one is told not to do.
  t.panel.pressed('typed', 'zebra again'); await until(() => /again/.test(t.b.reply), 'the second answer'); await idle(t)
  assert.doesNotMatch(JSON.stringify([...t.pages.map(p => (p.board ? { ...p.board, reply: '' } : p)), t.saved]), /zebra/)
  t.panel.heard({ final: 'open the calendar for tomorrow' }); assert.ok(t.b.heard); await until(() => /calendar/.test(t.b.reply), 'the next answer'); await idle(t); t.panel.pressed('mic', 'off'); t.panel.pressed('dismiss')
})
test('"ruko" stops the hands at once, and Esc twice as well', async () => {
  t.panel.pressed('typed', 'HANG'); await until(() => t.b.status === 'running' && t.b.doing, 'the task'); assert.ok(t.hands.includes('hidden'))
  t.hands.length = 0; t.panel.heard({ final: 'Ruko!' }); assert.equal(t.hands[0], 'halt'); await idle(t); assert.ok(t.hands.includes('seen'))
  t.panel.pressed('typed', 'HANG'); await until(() => t.b.status === 'running' && t.b.doing, 'the task')
  t.panel.escape(); assert.equal(t.b.status, 'running'); t.panel.escape(); await idle(t)
})
test('the window makes room for the agent, but not while you are using it', async () => {
  await t.panel.received({ op: 'resume', n: 99 }); t.panel.window('settings'); assert.ok(t.window.on && t.b.deskSeen); t.panel.used(true)
  const look = t.panel.received({ op: 'look', id: 1 }); await sleep(150); assert.ok(t.b.you && t.window.on)
  t.window.using = false; await look; assert.ok(!t.window.on && !t.b.deskSeen && !t.b.you)
})
test('you come first: a step waits until you let go of the mouse', async () => {
  t.at = { ago: 0.1, used: true }; let r: any = null
  const w = t.panel.received({ op: 'yours', id: 2 }).then(() => { r = true }); await sleep(120); assert.ok(t.b.you && !r); t.at = { ago: 2, used: true }; await w; assert.ok(!t.b.you); t.at = { ago: 5, used: false }
})
test('the agent’s clicks go through the logo, and the pet comes along', async () => {
  t.hands.length = 0; t.pages.length = 0
  await t.panel.received({ op: 'click', id: 3, x: 300, y: 150, bundle: 'notepad' })
  assert.deepEqual(t.hands, ['through', 'solid']); assert.deepEqual(t.pages.filter(p => p.play), [{ play: 'hand', x: 200, y: 100 }, { play: 'point', x: 200, y: 100 }, { play: 'swim', x: 200, y: 100 }]); assert.deepEqual(t.done.at(-1), { op: 'click', x: 300, y: 150, bundle: 'notepad' })
})
test('the agent has a cursor of its own, also while it types, and gives yours back at the end', async () => {
  t.pages.length = 0; await t.panel.received({ op: 'type', id: 4, text: 'hello', bundle: 'notepad' }); assert.deepEqual(t.pages.filter(p => p.play), [{ play: 'write' }])
  t.pages.length = 0; await t.panel.received({ op: 'drag', id: 5, x: 30, y: 60, x2: 300, y2: 150, bundle: 'notepad' }); assert.deepEqual(t.pages.filter(p => p.play === 'hand'), [{ play: 'hand', x: 20, y: 40 }, { play: 'hand', x: 200, y: 100 }])
  t.hands.length = 0; t.panel.pressed('typed', 'SAY hello'); await until(() => t.b.reply, 'the answer'); await idle(t); await sleep(20); assert.deepEqual(t.hands.filter(o => o === 'fresh' || o === 'back'), ['fresh', 'back']); t.panel.pressed('dismiss')
})
test('before something hard to undo it waits, and any other word than yes calls it off', async () => {
  const ask = async (f: () => void) => { t.panel.pressed('typed', 'HANG'); await until(() => t.b.status === 'running' && t.b.doing, 'the task'); let ok: any; const before = t.done.length; void t.panel.received({ op: 'review', id: 9, text: 'Send this?', seconds: 0.3 }).then(() => { ok = true }); await until(() => t.b.review, 'the card'); assert.equal(card(t.b), 'review'); f(); await until(() => ok, 'the end'); assert.equal(t.b.review, null); assert.equal(t.done.length, before); t.panel.pressed('stop'); await idle(t) }
  await ask(() => t.panel.pressed('review', 'no')); await ask(() => t.panel.heard({ final: 'nahi' })); await ask(() => t.panel.escape()); await ask(() => {})
})
test('drawings are placed for the page, taken away one by one, and go with the answer', async () => {
  await t.panel.received({ op: 'draw', id: 4, shapes: [{ kind: 'circle', x: 300, y: 300, x2: 450, y2: 360, text: 'Here', color: 'red' }, { kind: 'note', x: 30, y: 30, x2: 30, y2: 30 }] })
  assert.deepEqual([t.b.shapes[0].x, t.b.shapes[0].y2], [200, 240]); t.panel.pressed('wipe', t.b.shapes[0].id); assert.equal(t.b.shapes.length, 1); assert.equal(card(t.b), 'drawn'); t.panel.pressed('clear'); assert.equal(card(t.b), null)
})
test('at the first start it asks everything once, on one page', async () => {
  const f = await open({ access: 'none' })
  try {
    await until(() => f.window.on, 'the window'); assert.equal(f.b.page, 'setup'); assert.equal(phase(f.b), 'setup')
    f.panel.pressed('desk', 'open paint'); assert.ok(f.window.on, 'nothing starts before it may')
    f.panel.pressed('access', 'full'); await until(() => phase(f.b) === 'idle' || f.b.status === 'running', 'it to be ready'); assert.equal(f.b.ask, null)
    f.panel.pressed('start'); assert.ok(!f.window.on && f.b.up); f.panel.pressed('me', { pet: 'dragon', coat: 9, who: 'Asha' }); assert.deepEqual([f.b.me.pet, f.b.me.coat, f.b.me.who, f.saved!.me.who], ['', 3, 'Asha', 'Asha'])
  } finally { await f.close() }
})
test('a newer version is put in place when you press, and never during a task', async () => {
  t.hands.length = 0; t.panel.pressed('update', 'check'); t.panel.pressed('update', 'restart'); assert.deepEqual(t.hands, ['look for a newer one'], 'there is nothing to restart for yet')
  t.panel.update({ state: 'ready', version: '9.9.9', text: '' }); t.panel.pressed('desk', 'HANG on'); await until(() => t.b.status === 'running', 'the task'); t.hands.length = 0; t.panel.pressed('update', 'restart'); assert.ok(!t.hands.includes('restart to update'))
  t.panel.pressed('stop'); await idle(t); t.panel.pressed('update', 'restart'); assert.ok(t.hands.includes('restart to update')); t.panel.update({ state: 'stuck', version: '9.9.9', text: '' }); t.hands.length = 0; t.panel.pressed('update', 'get'); assert.deepEqual(t.hands, ['open update'])
  t.panel.update({ state: 'current', version: '', text: '' })
})
test('the installer of a newer version is taken only if the maker has signed it, and is looked at again before it runs', async () => {
  const mine = generateKeyPairSync('ed25519'), other = generateKeyPairSync('ed25519'), data = Buffer.from('an installer '.repeat(500)), key = mine.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), page = new Map<string, Buffer | number>(), asked: string[] = [], dirs: string[] = []
  const get = (async (u: string) => { const p = new URL(u).pathname; asked.push(p); const a = page.get(p) ?? 404; return typeof a === 'number' ? new Response('', { status: a }) : new Response(new Uint8Array(a)) }) as unknown as typeof fetch
  const publish = (version: string, { by = mine.privateKey, says = version, file = data } = {}) => { page.clear(); const sha256 = createHash('sha256').update(data).digest('hex'); page.set('/latest/download/windows.json', Buffer.from(JSON.stringify({ version: says, size: data.length, sha256, signature: sign(null, signed(version, data.length, sha256), by).toString('base64') }))); page.set(`/download/v${says}/OpenDive-Setup.exe`, file) }
  const make = (limited = false, dir = mkdtempSync(join(tmpdir(), 'opendive-newer-'))) => { dirs.push(dir); const seen: string[] = [], n = new Newer('1.2.0', { from: 'http://x', key }, dir, u => seen.push([u.state, u.version].filter(Boolean).join(' ')), async () => limited, get); return { n, seen, dir } }
  try {
    // It comes by itself, waits, and runs once.
    publish('1.10.0'); let { n, seen, dir } = make(); await n.look(false); assert.deepEqual(seen, ['getting 1.10.0', 'ready 1.10.0'])
    // After the app was quit it is still there and not downloaded again.
    asked.length = 0; const again = make(false, dir); await again.n.look(false); assert.deepEqual(again.seen, ['getting 1.10.0', 'ready 1.10.0']); assert.ok(!asked.some(a => a.endsWith('.exe')))
    const ran: [string, string[]][] = []; assert.deepEqual(await Promise.all([n.restart((f, a) => { ran.push([f, a]) }), n.restart((f, a) => { ran.push([f, a]) })]), [true, false]); assert.deepEqual(ran, [[join(dir, 'OpenDive-Setup-1.10.0.exe'), ['--updated', '/S', '--force-run']]])
    // Changed on the disk meanwhile: it does not run.
    writeFileSync(join(dir, 'OpenDive-Setup-1.10.0.exe'), Buffer.alloc(data.length)); assert.equal(await again.n.restart(() => assert.fail('it must not run')), false); assert.match(again.seen.at(-1)!, /^error/); assert.ok(!existsSync(join(dir, 'OpenDive-Setup-1.10.0.exe')))
    // Not from the maker, an old one that calls itself new, or changed on the way.
    for (const how of [() => publish('1.3.0', { by: other.privateKey }), () => publish('1.1.0', { says: '1.3.0' }), () => publish('1.3.0', { file: Buffer.alloc(data.length) })]) { how(); const x = make(); await x.n.look(true); assert.match(x.seen.at(-1)!, /^error/); assert.equal(await x.n.restart(() => assert.fail('it must not run')), false) }
    // Not newer, or still being tested.
    for (const v of ['1.2.0', '1.1.9']) { publish(v); const x = make(); await x.n.look(true); assert.deepEqual(x.seen, ['checking', 'current']) }
    page.clear(); const none = make(); await none.n.look(true); assert.equal(none.seen.at(-1), 'current')
    // This file is no program, so it cannot start. A virus scanner can do the same to a real one. Then this app has to stay, because nothing would bring it back.
    publish('1.4.0'); const stays = make(); await stays.n.look(false); assert.equal(await stays.n.restart(), false); assert.equal(stays.seen.at(-1), 'stuck 1.4.0'); await start(process.execPath, ['-e', ''])
    // Or it starts and gives up. The next start knows it, does not try the same version again, but the one after it. And once it has worked, it is forgotten.
    publish('1.4.0'); const gave = make(); await gave.n.look(false); assert.equal(await gave.n.restart(() => {}), true); asked.length = 0
    const next = make(false, gave.dir); await next.n.look(false); await next.n.look(true); assert.deepEqual(next.seen, ['stuck 1.4.0', 'checking', 'stuck 1.4.0']); assert.ok(!asked.some(a => a.endsWith('.exe'))); assert.equal(await next.n.restart(() => assert.fail('it must not run')), false)
    publish('1.5.0'); await next.n.look(false); assert.equal(next.seen.at(-1), 'ready 1.5.0'); assert.ok(existsSync(join(gave.dir, 'tried'))); new Newer('1.4.0', { from: 'http://x', key }, gave.dir, () => {}); assert.ok(!existsSync(join(gave.dir, 'tried')))
    // Not over a hotspot, unless you ask. And what fails by itself says nothing.
    publish('1.3.0'); const phone = make(true); await phone.n.look(false); assert.deepEqual(phone.seen, []); await phone.n.look(true); assert.equal(phone.seen.at(-1), 'ready 1.3.0')
    page.set('/latest/download/windows.json', 500); const off = make(); await off.n.look(false); assert.deepEqual(off.seen, []); await off.n.look(true); assert.match(off.seen.at(-1)!, /^error/)
  } finally { for (const d of dirs) rmSync(d, { recursive: true, force: true }) }
})
test('a click is taken as soon as the mouse is about to be there, but not beside it', () => {
  const bar: [number, number, number, number][] = [[400, 60, 600, 100]], go = (x: number, y: number, dx: number, dy: number, ms = 14) => soon(bar, { x: x - dx, y: y - dy, at: 1000 - ms }, { x, y, at: 1000 })
  assert.ok(soon(bar, null, { x: 500, y: 80, at: 0 }), 'on it'); assert.ok(go(500, 150, 0, -20), 'quickly up to it'); assert.ok(go(330, 80, 20, 0), 'from the side')
  assert.ok(!go(500, 150, 0, -2), 'slowly, so there is time'); assert.ok(!go(500, 150, 0, 20), 'away from it'); assert.ok(!go(300, 150, 20, 0), 'past it'); assert.ok(!go(500, 150, 0, 0), 'it stands beside it'); assert.ok(!go(500, 150, 0, -20, 500), 'that was long ago'); assert.ok(!go(500, 260, 0, -90), 'still far away'); assert.ok(!soon([], null, { x: 500, y: 80, at: 0 }))
})
test('damaged settings do no harm', () => {
  assert.deepEqual(personal({ theme: 4, pet: { a: 1 }, coat: 'x', swims: 'no', extra: 'gun', who: 'x'.repeat(99) }), { who: 'x'.repeat(24), name: '', theme: 'cream', glass: 'white', pet: '', coat: 0, extra: 'none', swims: true })
  assert.deepEqual(prefs(null).me.pet, 'otter'); assert.equal(prefs({ spot: [1, 'a'] }).spot, null); assert.equal(prefs({ window: [1, 2, 3] }).window, null)
})
test('the Windows app has the same logo, glass and pets as the one on the Mac', () => {
  const read = (f: string) => readFileSync(join(import.meta.dirname, '..', f), 'utf8'), all = (s?: string) => [...(s ?? '').matchAll(/(?:0x|#)([0-9A-F]{6})/g)].map(m => m[1]), same = (win: string[], mac: string[], what: string) => { assert.ok(win.length > 3, what); assert.deepEqual(win, mac, what) }
  const figures = [read('windows/ui/figure.ts'), read('native/Figure.swift')], looks = [read('windows/ui/look.ts'), read('native/Look.swift')], pets = [read('windows/ui/pet.ts'), read('native/Pet.swift')]
  for (const name of ['cream', 'snow', 'lagoon', 'violet', 'rose', 'coral', 'graphite']) {
    same(all(new RegExp(`${name}: \\{(.*)\\}`).exec(figures[0])?.[1]), all(new RegExp(`static let ${name} = Wear\\((.*)\\)`).exec(figures[1])?.[1]), `the fur of ${name}`)
    // The Mac has one colour more, for its real glass.
    const mac = new RegExp(`Theme\\("${name}", (light: .*?), glass: 0x\\w+, (bold: .*)`, 'i').exec(looks[1])!
    same(all(new RegExp(`id: '${name}', (.*)`).exec(looks[0])?.[1]), all(mac[1] + mac[2]), `the glass of ${name}`)
  }
  for (const id of ['otter', 'cat', 'dog', 'fox', 'bunny', 'panda', 'penguin', 'axolotl']) same(all(new RegExp(`id: '${id}', (.*)`).exec(pets[0])?.[1]), all(new RegExp(`Species\\(id: "${id}",[^\\n]*\\n(.*)`).exec(pets[1])?.[1]), `the ${id}`)
})

// ---------- listening ----------
const rate = 16_000, noise = (seconds: number, loud = 0.0003) => Float32Array.from({ length: Math.round(rate * seconds) }, () => (Math.random() - 0.5) * 2 * loud)
/** Something with the ups and downs of a voice. */
const voice = (seconds: number) => Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => Math.sin(i * 0.07) * (0.10 + 0.09 * Math.sin(i / rate * 23)) * (0.6 + 0.4 * Math.random()))
/** Plays sound into it ten times faster than a microphone, and gives the readers time in between. */
async function play(l: Listener, ...parts: Float32Array[]) { for (const p of parts) for (let i = 0; i < p.length; i += 640) { l.add(p.slice(i, i + 640)); await sleep(i % 6400 ? 0 : 4) } await sleep(30) }
/** A reader that knows beforehand what is said in each stretch. */
const reader = (texts: string[], live = true, wait = 1): Ear & { heard: number[] } => {
  let n = 0
  const e: Ear & { heard: number[] } = { heard: [], async read(s) { e.heard.push(s.length / rate); const t = texts[n++] ?? ''; await sleep(wait); return t } }
  if (live) e.live = async () => { let long = 0; return { async feed(s) { long += s.length; return long > rate * 0.4 ? (texts[n] ?? '').split(' ').slice(0, Math.ceil(long / rate * 3)).join(' ') : '' }, async end() { return '' } } }
  return e
}
function listen(first: Ear, second: Ear | null = null) { const got: Said[] = [], l = new Listener(s => { if (!('level' in s)) got.push(s) }, first, second); l.urgent = isStop; l.unfinished = isOpen; return { l, got, finals: () => got.filter(s => 'final' in s) as { final: string; other?: string }[] } }

test('it hears where an instruction ends, waits in the middle of a sentence, and loses no beginning', async () => {
  const ear = reader(['Open the calendar.', 'Write to.', 'Asha that I am late.', 'Thanks.']), { l, got, finals } = listen(ear)
  await play(l, noise(1), voice(1.5), noise(1.2)); assert.deepEqual(finals(), [{ final: 'Open the calendar.' }]); assert.ok(ear.heard[0] > 1.7, 'the moment before belongs to it'); assert.deepEqual(got.filter(s => 'hearing' in s), [{ hearing: true }, { hearing: false }])
  await play(l, voice(0.9), noise(1.1)); assert.equal(finals().length, 1, 'it goes on after "to"'); await play(l, voice(1.4), noise(1.2)); assert.equal(finals()[1].final, 'Write to Asha that I am late.')
  await play(l, noise(6, 0.004)); assert.equal(finals().length, 2, 'a fan is not a voice')
})
test('a pause counts as long as it was, also when the reading takes longer', async () => {
  // Everything is read only after all of it was said.
  const a = listen(reader(['Open the calculator.', 'Now make the window bigger.'], false, 500)); await play(a.l, noise(0.5), voice(1.4), noise(1.2), voice(1.4), noise(1)); await until(() => a.finals().length > 1, 'both', 4000); assert.deepEqual(a.finals(), [{ final: 'Open the calculator.' }, { final: 'Now make the window bigger.' }])
  const b = listen(reader(['Open the.', 'calculator', 'and make it bigger.'], false, 500)); await play(b.l, noise(0.5), voice(1.4), noise(1.2), voice(1.3), noise(0.56), voice(1.4), noise(1)); await until(() => b.finals().length, 'the whole sentence', 5000); await sleep(100); assert.deepEqual(b.finals(), [{ final: 'Open the calculator and make it bigger.' }])
})
test('"stop" counts at once, and after Stop the rest of the sentence is forgotten', async () => {
  const { l, finals } = listen(reader(['Ruko.', 'and one more thing', 'Open the mail.']))
  await play(l, noise(0.5), voice(0.5), noise(0.4)); assert.deepEqual(finals(), [{ final: 'Ruko.' }], 'without the longer pause')
  await play(l, noise(0.6), voice(0.7)); l.forget(); assert.equal(l.unsent, ''); await play(l, voice(0.6), noise(1.5)); assert.equal(finals().length, 1); await play(l, voice(1.2), noise(1.2)); assert.equal(finals()[1].final, 'and one more thing')
})
test('of two listeners the careful one counts, and nobody waits for it when it is slow', async () => {
  const careful = reader(['Open the mail from Asha.'], false), a = listen(reader(['Open the male from Asha.']), careful); await play(a.l, noise(0.5), voice(1.5), noise(1.2)); assert.deepEqual(a.finals(), [{ final: 'Open the mail from Asha.', other: 'Open the male from Asha.' }])
  // It begins during the pause, and does not read the same again after it. If you go on, it reads all of it.
  assert.equal(careful.heard.length, 1)
  const late = reader(['Open the', 'Open the mail from Asha.'], false), e = listen(reader(['Open the male from Asha.']), late); await play(e.l, noise(0.5), voice(1.4), noise(0.4), voice(1.4), noise(1.2)); assert.equal(e.finals().at(-1)?.final, 'Open the mail from Asha.'); assert.ok(late.heard[1] > 3, 'all of it')
  const b = listen(reader(['Same words.']), reader(['Same words.'], false)); await play(b.l, noise(0.5), voice(1.5), noise(1.2)); assert.deepEqual(b.finals(), [{ final: 'Same words.' }])
  const c = listen(reader(['Open the mail.']), reader(['Too late.'], false, 9000)); await play(c.l, noise(0.5), voice(1), noise(1.5)); await until(() => c.finals().length, 'the quick one', 4000); assert.deepEqual(c.finals(), [{ final: 'Open the mail.' }])
  let again = 0
  const d = listen({ async read() { again++; return 'read again' }, async live() { return { async feed() { return 'open' }, async end() { return 'Open the mail.' } } } }); await play(d.l, noise(0.5), voice(1), noise(1.2)); assert.deepEqual([d.finals(), again], [[{ final: 'Open the mail.' }], 0])
  assert.ok(recites('Send Delete Archive', ['Send', 'Delete', 'Archive', 'Reply'])); assert.ok(!recites('Archive the mail and send a reply', ['Send', 'Delete', 'Archive', 'Reply']))
})
test('what it takes for a language that nobody spoke is read again as English', async () => {
  // Instead of the real library: a small one that hears Latvian first.
  const asked: unknown[] = []; (globalThis as any).asked = asked
  const library = `data:text/javascript,${encodeURIComponent(`export const initialize = async () => {}; const texts = { 1: 'Tadas m\u0113ksants if it were cut.', 2: '\u0938\u092b\u093e\u0930\u0940 \u0916\u094b\u0932\u094b', 3: '' }
    export const TranscribeModel = { load: async () => ({ backend: 'test', dispose() {}, createSession: () => ({ run: async (s, o) => { asked.push([s.length, o.language]); return { text: o.language === 'en' && s.length !== 3 ? 'That does not make sense.' : texts[s.length] ?? '' } } }) }) }`)}`
  const e = await openEar('', { library }); asked.length = 0
  assert.equal(await e.read(new Float32Array(1)), 'That does not make sense.'); assert.equal(await e.read(new Float32Array(2)), 'सफारी खोलो'); assert.equal(await e.read(new Float32Array(3)), ''); assert.deepEqual(asked, [[1, 'auto'], [1, 'en'], [2, 'auto'], [3, 'auto'], [3, 'en']])
  const odd = (text: string, mark = '') => astray({ text, mark }); assert.ok(!odd('Open the café menu') && !odd('Open Safari और मौसम दिखाओ') && odd('Erzählen Hyorphen alia.') && odd(' … ') && odd('Tadas in Mail', 'lv') === false && odd('Oli said be warned', 'de'))
  const as: unknown[] = [], l = listen({ async read(_s, _n, how) { as.push(how); return 'That does not make sense.' }, async live() { return { async feed() { return 'Tadas' }, async end() { return 'Tadas mēksants.' } } } }); await play(l.l, noise(0.5), voice(1), noise(1.2)); assert.deepEqual([l.finals(), as], [[{ final: 'That does not make sense.' }], ['en']])
})
test('a sentence in another language counts as it is, and Hindi, English and the languages of India stay with the first listener', async () => {
  const is = (text: string, mark: string, guess: Record<string, number> | null, first?: string) => foreign({ text, mark }, guess, first)
  assert.ok(is('Überprüfe meine Mail.', 'de', { de: 0.9, nl: 0.05 })); assert.ok(is('Está bien que puedas postear esto', '', { es: 0.8 })); assert.ok(is('오늘 무슨 이벤트 있어?', '', { ko: 1 })); assert.ok(is('Nhiệt độ của ngày mai sẽ nóng hay không', '', { as: 0.6, vi: 0.3 }))
  // The small model takes the English of India for many things, so it never decides alone.
  assert.ok(!is('In today era, feminism is a priority', '', { az: 0.83 })); assert.ok(!is('Open the mail', 'en', { cy: 0.4, nl: 0.6 })); assert.ok(!is('तुम्हीं अंदर हम दे पिरामिड्स', '', { mr: 0.9 })); assert.ok(!is('Tadas mēksants if it were cut.', '', { en: 0.7, lv: 0.2 })); assert.ok(!is('', '', { th: 1 }))
  // Without the small model, letters and marks tell most of it. On a Mac that is set to German only, German is at home.
  assert.ok(is('Ты принес новые схемы.', '', null) && is('Va te coucher.', 'fr', null) && !is('Open Safari', '', null)); assert.ok(!is('Überprüfe meine Mail.', 'de', { de: 0.9 }, 'de') && is('Open the mail', 'en', { en: 0.9 }, 'de') === false)
  const asked: unknown[] = []; (globalThis as any).asked = asked
  const library = `data:text/javascript,${encodeURIComponent(`export const initialize = async () => {}; const texts = { 9001: '\u00dcberpr\u00fcfe meine Mail. <de-DE>', 9002: '\u0938\u092b\u093e\u0930\u0940 \u0916\u094b\u0932\u094b <hi-IN>', 9003: 'Tadas m\u0113ksants <lv-LV>' }
    export const TranscribeModel = { load: async () => ({ backend: 'test', dispose() {}, createSession: () => ({ run: async (s, o) => { asked.push([s.length, o.language]); const t = o.language === 'en' ? 'That makes sense.' : texts[s.length] ?? ''; return { text: o.keepSpecialTags ? t : t.replace(/ <.*/, '') } } }), createLangIdSession: () => ({ run: async s => { asked.push(['which', s.length]); return { candidates: [{ code: s.length === 9001 ? 'de' : 'en', p: 0.9 }] } } }) }) }`)}`
  const e = await openEar('', { library }), which = await finder('', library); asked.length = 0
  assert.deepEqual(await understand(e, new Float32Array(9001), which), { text: 'Überprüfe meine Mail.', foreign: true }); assert.deepEqual(asked, [[9001, 'auto'], ['which', 9001]]); asked.length = 0
  assert.deepEqual(await understand(e, new Float32Array(9002), which), { text: 'सफारी खोलो', foreign: false }); assert.deepEqual(asked, [[9002, 'auto']], 'Hindi needs no second look'); asked.length = 0
  assert.deepEqual(await understand(e, new Float32Array(9003), which), { text: 'That makes sense.', foreign: false }); assert.deepEqual(asked, [[9003, 'auto'], ['which', 9003], [9003, 'en']])
  assert.deepEqual(await which(new Float32Array(100)), {}, 'too short to tell')
})
test('the speech model arrives whole or not at all, and an interrupted download goes on', async () => {
  const data = Buffer.from(Array.from({ length: 300_000 }, (_, i) => i * 7 % 251)), dir = mkdtempSync(join(tmpdir(), 'opendive-model-')), asked: (string | undefined)[] = []
  let cut = true
  const s = createServer((q, r) => { asked.push(q.headers.range); const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0); r.writeHead(from ? 206 : 200, { 'content-length': data.length - from }); if (cut) { r.write(data.subarray(from, from + 100_000)); setTimeout(() => r.destroy(), 30) } else r.end(data.subarray(from)) })
  await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok))
  const m = { file: 'm.gguf', size: data.length, sha256: createHash('sha256').update(data).digest('hex'), url: `http://127.0.0.1:${(s.address() as { port: number }).port}/` }, parts: number[] = []
  try {
    await assert.rejects(fetchFile(dir, m, () => {}), /interrupted/); assert.ok(!have(dir, m)); cut = false; await fetchFile(dir, m, p => parts.push(p)); assert.ok(have(dir, m)); assert.deepEqual(asked, [undefined, 'bytes=100000-']); assert.deepEqual(readFileSync(join(dir, 'm.gguf')), data); assert.equal(parts.at(-1), 1)
    await assert.rejects(fetchFile(dir, { ...m, file: 'n.gguf', sha256: '0'.repeat(64) }, () => {}), /thrown away/); assert.ok(!existsSync(join(dir, 'n.gguf')) && !existsSync(join(dir, 'n.gguf.part')))
  } finally { s.close(); rmSync(dir, { recursive: true, force: true }) }
})
