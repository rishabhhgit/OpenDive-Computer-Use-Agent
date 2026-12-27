import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, net, powerMonitor, protocol, screen, session, shell, systemPreferences, Tray, type Display, type MenuItemConstructorOptions, type NativeImage, type WebContents } from 'electron'
import { appendFileSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cleanEnv, DATA } from '../../engine/util.ts'
import { phase, working } from '../ui/board.ts'
import type { FromApp } from '../ui/bridge.ts'
import { Ears } from './ears.ts'
import { Link } from './link.ts'
import { Newer, type Source } from './newer.ts'
import { soon, type Box, type Way } from './soon.ts'
import { Panel, prefs, type Prefs, type World } from './panel.ts'

// OpenDive for Windows: a logo at the top of the screen that does on your PC what you say or type. This part has the windows, the tray and the shortcut.
// What it does with them is in panel.ts. The engine is the same as on the Mac, and the hands and eyes are a small program of their own, see windows/hands.

const ROOT = join(import.meta.dirname, '../..'), UI = join(ROOT, 'windows/ui'), WIN = process.platform === 'win32'
const { version: VERSION, updates: UPDATES } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string; updates?: Source }
/** Only for the tests, never in the app that is installed: with these, any program could give it hands of its own. */
const test = (name: string) => (app.isPackaged ? undefined : process.env[name])
app.setPath('userData', join(DATA, 'app')); app.setAppUserModelId('local.opendive'); app.enableSandbox()
// The voices of Windows and the little sounds may start by themselves.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }])

/** What goes wrong here is written down, and it goes on. Otherwise a window full of code would come up and stop everything. */
function wrong(what: unknown) {
  const log = join(DATA, 'app.log'), text = `${new Date().toISOString()} ${what instanceof Error ? what.stack : String(what)}\n`
  console.error(text)
  try { if (statSync(log).size > 1_000_000) rmSync(log) } catch { /* there is none yet */ }
  try { appendFileSync(log, text, { mode: 0o600 }) } catch { /* the disk is full */ }
}
process.on('uncaughtException', wrong); process.on('unhandledRejection', wrong)

// ---------- what it remembers ----------
const file = join(DATA, 'app.json')
let kept: Prefs = prefs((() => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null } })())
function save(p: Prefs) { kept = p; const text = JSON.stringify(p); try { writeFileSync(`${file}.new`, text); renameSync(`${file}.new`, file) } catch { try { writeFileSync(file, text) } catch { /* The disk is full. It goes on without. */ } } }

// ---------- windows ----------
let bar: BrowserWindow, desk: BrowserWindow, ink: BrowserWindow | null = null, panel: Panel, ears: Ears, tray: Tray | null = null, ending = false
const hands = new Link(), engine = new Link()
const page = { preload: join(import.meta.dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, devTools: !app.isPackaged }
/** Nothing in a page can lead anywhere else. If a page ever crashes or freezes, it is loaded again and gets everything it has to show. */
function closed(w: BrowserWindow) {
  const c = w.webContents
  c.setWindowOpenHandler(() => ({ action: 'deny' })); c.on('will-navigate', e => e.preventDefault()); w.removeMenu?.()
  c.on('render-process-gone', (_, d) => { wrong(`A page ended: ${c.getURL()} ${d.reason} ${d.exitCode}`); if (!ending && !w.isDestroyed() && !tooOften.pages()) c.reload() })
  w.on('unresponsive', () => { wrong(`A page does not answer: ${c.getURL()}`); c.forcefullyCrashRenderer() })
}
const tell = (m: FromApp) => { for (const w of [bar, desk, ink]) if (w && !w.isDestroyed()) w.webContents.send('tell', m) }

/** The screen the logo is on. The agent works on the first one. */
function home(): Display { return screen.getAllDisplays().find(d => d.id === kept.screen) ?? screen.getPrimaryDisplay() }
/** All of a screen but one line, or Windows would think that a film or a game is running and hold back every message. */
const cover = (d: Display) => ({ x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height - 1 })
/** A sheet of glass over the whole screen that lets everything through. The logo, its cards and the drawings are on it. */
function glass(name: string, d: Display) {
  const w = new BrowserWindow({ ...cover(d), show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, roundedCorners: false, thickFrame: false, alwaysOnTop: true, title: 'OpenDive', webPreferences: { ...page, backgroundThrottling: false } })
  w.setAlwaysOnTop(true, 'screen-saver'); w.setIgnoreMouseEvents(true); closed(w)
  void w.loadURL(`app://opendive/bar.html?${name}`)
  return w
}
function place() {
  const d = home(), first = screen.getPrimaryDisplay(), { x, y } = d.bounds, k = d.workArea
  bar.setBounds(cover(d))
  bar.webContents.send('tell', { place: { work: [k.x - x, k.y - y, k.width, k.height], spot: kept.spot, ink: d.id === first.id } } satisfies FromApp)
  // The agent draws and clicks on the first screen. If the logo is on another one, there is a second sheet for that.
  if (d.id !== first.id && !ink) { ink = glass('ink', first); ink.webContents.once('did-finish-load', () => { ink?.showInactive(); ink?.webContents.send('tell', { board: panel.b }) }) } else if (d.id === first.id && ink) { ink.destroy(); ink = null } else ink?.setBounds(cover(first))
  around()
}
/** Real pixels for each point on the first screen. The hands count in pixels. */
const scale = () => (WIN ? screen.getPrimaryDisplay().scaleFactor : 1)
/** Where the hands tell every movement of the pointer, so that the eyes can follow and clicks are taken in time. */
function around() {
  const d = home(), k = WIN ? d.scaleFactor : 1, o = WIN ? screen.dipToScreenPoint({ x: d.bounds.x, y: d.bounds.y }) : d.bounds, w = d.workArea, s = kept.spot
  const x = s ? w.x - d.bounds.x + s[0] * w.width : w.width / 2, y = s ? w.y - d.bounds.y + s[1] * w.height : 8
  hands.send({ op: 'around', box: [o.x + (x - 460) * k, o.y + (y - 680) * k, o.x + (x + 460) * k, o.y + (y + 780) * k].map(Math.round) })
}

// ---------- the pointer ----------
let solid = false, through = false, front = 0
/** What can be pressed on the page, as it has told last. `early`: until then clicks are taken already, because the pointer is about to be there. The page then says whether it really is. */
let parts: Box[] = [], early = 0, way: Way | null = null
/** Clicks count only where something is drawn. Everywhere else, and while the agent clicks, they go to the app behind. */
const take = () => {
  const free = !((solid || Date.now() < early) && !through && panel.b.up) && !(solid && panel.b.shapes.length > 0 && !through)
  // Only if it changes. Windows sets up the window anew each time, and in the middle of a click or while the text field gets the keyboard that undoes it.
  if (free !== passes) { passes = free; bar.setIgnoreMouseEvents(free) }
}
let passes = true
let late: NodeJS.Timeout | undefined
function pointer() {
  if (!bar.isVisible()) return
  const p = screen.getCursorScreenPoint(), b = bar.getBounds(), inside = p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height
  const now = { x: p.x - b.x, y: p.y - b.y, at: Date.now() }
  if (!solid && inside && soon(parts, way, now)) { const fresh = now.at >= early; early = now.at + 150; if (fresh) take(); clearTimeout(late); late = setTimeout(take, 160) }
  way = now
  bar.webContents.send('tell', { pointer: inside ? [now.x, now.y] : null } satisfies FromApp)
}
// While it takes clicks it looks again by itself, so that it can never keep one that is not for it. A pen or another program can also move the pointer without a mouse.
let last = '', beat = 0
setInterval(() => {
  if (!bar || bar.isDestroyed() || !bar.isVisible() || (!solid && hands.running && ++beat % 3)) return
  const p = screen.getCursorScreenPoint(), now = `${p.x},${p.y}`
  if (solid || now !== last) { last = now; pointer() }
}, 100)
/** Gives the keyboard back to the window you were working in. Windows would choose any other one of this app. */
const raise = (window: number) => { if (window) hands.call('raise', { window }).catch(() => {}) }

// ---------- starting ----------
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => panel?.window())
  app.on('window-all-closed', () => {})
  void app.whenReady().then(start)
}
async function start() {
  protocol.handle('app', r => {
    const { host, pathname } = new URL(r.url), p = normalize(join(UI, decodeURIComponent(pathname)))
    if (host !== 'opendive' || !p.startsWith(UI + sep)) return new Response('', { status: 404 })
    return net.fetch(pathToFileURL(p).href)
  })
  // The microphone, for our own page. Nothing else.
  const ours = (c: WebContents | null) => !!c?.getURL().startsWith('app://opendive/')
  session.defaultSession.setPermissionRequestHandler((c, what, ok) => ok(what === 'media' && ours(c)))
  session.defaultSession.setPermissionCheckHandler((c, what) => what === 'media' && ours(c))
  Menu.setApplicationMenu(null)

  ears = new Ears(DATA, kept.twice, tell, h => panel.heard(h), s => panel.speech(s), () => hands.call('limited', {}, 3000).then(r => r.limited === true).catch(() => false))
  const world: World = {
    engine: m => engine.send(m), begin: startEngine, hands: { call: (op, a, ms) => hands.call(op, a, ms), send: m => hands.send(m) }, pages: tell,
    bar: {
      show(on) { if (on) { if (!bar.isVisible()) bar.showInactive(); bar.moveTop() } else if (!panel.b.shapes.length) bar.hide() },
      keys(on) {
        if (!on) { bar.setFocusable(false); bar.setSkipTaskbar(true); if (front) raise(front); else bar.blur(); return }
        // The window you are working in gets the keyboard back afterwards.
        hands.call('front', {}, 400).then(r => { front = r.window || front }).catch(() => {}).finally(() => { bar.setFocusable(true); bar.setSkipTaskbar(true); bar.focus(); bar.webContents.focus(); tell({ play: 'focus' }) })
      },
      focused: () => bar.isFocused(), through(on) { through = on; take() },
      // The agent must not see its own logo, and nobody needs it in a recording of what it does.
      hidden(on) { for (const w of [bar, ink]) w?.setContentProtection(on) },
      home() { place() }, spot() { around() },
    },
    desk: {
      visible: () => desk.isVisible() && !desk.isMinimized(), using: () => desk.isFocused(),
      show() {
        const fresh = !desk.isVisible()
        hands.call('front', {}, 400).then(r => { before = r.window || before }).catch(() => {}).finally(() => { if (desk.isMinimized()) desk.restore(); desk.show(); desk.focus() })
        return fresh
      },
      away: leave, small: () => desk.minimize(), close() { if (!desk.isVisible()) return; leave(); panel.windowClosed() },
      carry(way) { if (way === 'start') { const [x, y] = desk.getPosition(); from = [x, y]; size = desk.getSize() as [number, number]; return } if (Array.isArray(way)) desk.setBounds({ x: Math.round(from[0] + way[0]), y: Math.round(from[1] + way[1]), width: size[0], height: size[1] }) },
    },
    ears,
    page(x, y) { const k = scale(); return { x: x / k, y: y / k } },
    mic: () => (WIN || process.platform === 'darwin') && !test('OPENDIVE_TEST') ? systemPreferences.getMediaAccessStatus('microphone') === 'granted' : true,
    open(what, url = '') { if (what === 'mic') void shell.openExternal('ms-settings:privacy-microphone'); else if (what === 'update') void shell.openExternal(`${UPDATES!.from}/latest`); else if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url) },
    update: { look: asked => void news.look(asked), restart: () => void news.restart().then(ok => { if (ok) app.quit() }) }, copy: t => clipboard.writeText(t), shortcut: listenFor, tray: on => { busy = on; dress() }, menu: which => menu(which).popup(), save, quit: () => app.quit(),
  }
  const news = new Newer(VERSION, UPDATES, join(DATA, 'update'), u => panel.update(u), () => hands.call('limited', {}, 3000).then(r => r.limited === true, () => false))
  panel = new Panel(world, kept, VERSION)

  bar = glass('bar', home())
  desk = window()
  ipcMain.on('act', (e, what: unknown, value: unknown) => {
    if (typeof what !== 'string' || !ours(e.sender)) return
    if (what === 'here') { const b = BrowserWindow.fromWebContents(e.sender); b?.webContents.send('tell', { board: panel.b }); if (b === bar) { place(); if (panel.b.up) bar.showInactive() } return }
    if (what === 'solid') {
      solid = value === true
      if (!solid) {
        // The page may have answered about a place where the pointer was a moment ago. If it is on something now, it is asked again before a click can get lost.
        const p = screen.getCursorScreenPoint(), at = bar.getBounds(), still = soon(parts, null, { x: p.x - at.x, y: p.y - at.y, at: Date.now() })
        early = still ? Date.now() + 150 : 0
        if (still) { clearTimeout(late); late = setTimeout(take, 160); pointer() }
      }
      return take()
    }
    if (what === 'parts') { if (Array.isArray(value)) parts = value as Box[]; return }
    if (what === 'tray') return faces(value)
    if (what === 'heard') return ears.from(value)
    panel.pressed(what, value)
  })
  for (const [name, on] of [['focus', true], ['blur', false]] as const) bar.on(name as 'focus', () => panel.keys(on))
  startHands(); panel.start(); ears.begin()
  if (!test('OPENDIVE_TEST')) { setTimeout(() => void news.look(false), 20_000); setInterval(() => void news.look(false), 300_000) }

  screen.on('display-metrics-changed', moved); screen.on('display-added', moved); screen.on('display-removed', moved)
  powerMonitor.on('lock-screen', () => panel.locked(true)); powerMonitor.on('unlock-screen', () => panel.locked(false)); powerMonitor.on('suspend', () => panel.locked(true)); powerMonitor.on('resume', () => panel.locked(false))
}
/** With another screen, positions from the last picture are wrong, so the agent has to look again. */
function moved() { hands.send({ op: 'changed' }); place() }
let from: [number, number] = [0, 0], size: [number, number] = [680, 620], before = 0
/** The window goes, and the one you came from is in front again. */
function leave() { const used = desk.isFocused(); desk.hide(); if (used) raise(before) }
/** The window with the pages. In the middle, and low enough that the logo at the top of the screen does not cover it. */
function window() {
  const k = screen.getPrimaryDisplay().workArea, top = k.y + 8 + 99 + 16, high = Math.min(620, k.y + k.height - top - 12), s = kept.window
  const seen = s && screen.getAllDisplays().some(d => s[0] + s[2] > d.workArea.x + 60 && s[0] < d.workArea.x + d.workArea.width - 60 && s[1] >= d.workArea.y - 8 && s[1] < d.workArea.y + d.workArea.height - 60)
  const w = new BrowserWindow({ ...(seen ? { x: s[0], y: s[1], width: s[2], height: s[3] } : { x: Math.round(k.x + k.width / 2 - 340), y: top, width: 680, height: high }), minWidth: 580, minHeight: 400, show: false, frame: false, maximizable: false, fullscreenable: false, backgroundColor: kept.me.glass === 'dark' ? '#05162B' : '#F4F9FF', title: 'OpenDive', icon: join(UI, 'art/icon.png'), webPreferences: page })
  closed(w); void w.loadURL('app://opendive/desk.html')
  const note = () => panel.windowSeen(w.isVisible() && !w.isMinimized(), w.isFocused())
  for (const e of ['focus', 'blur', 'show', 'hide', 'minimize', 'restore']) w.on(e as 'focus', note)
  // Closing it only puts it away.
  w.on('close', e => { if (ending) return; e.preventDefault(); leave(); panel.windowClosed() })
  const keep = () => { if (w.isVisible() && !w.isMinimized()) { const b = w.getBounds(); kept.window = [b.x, b.y, b.width, b.height]; panel.remember(kept.window) } }
  w.on('moved', keep); w.on('resized', keep); w.on('hide', keep)
  return w
}

// ---------- the engine and the hands ----------
/** Trying again and again would only heat the PC. */
const often = () => { let l: number[] = []; return () => { const now = Date.now(); l = [...l.filter(t => now - t < 60_000), now]; return l.length > 5 } }
const tooOften = { engine: often(), hands: often(), pages: often() }
function startEngine() {
  if (tooOften.engine()) return void setImmediate(() => panel.engineEnded(`Something keeps going wrong. Details are in engine.log in ${DATA}.`))
  engine.received = m => void panel.received(m); engine.ended = () => { if (!ending) panel.engineEnded() }
  engine.start(process.execPath, [join(ROOT, 'engine/main.js')], { ...process.env, ELECTRON_RUN_AS_NODE: '1', OPENDIVE_DATA: DATA }, join(DATA, 'engine.log'))
}
function startHands() {
  const file = test('OPENDIVE_HANDS') ?? join(app.isPackaged ? process.resourcesPath : join(ROOT, 'windows'), 'hands/opendive-hands.exe'), script = /\.[cm]?[jt]s$/.test(file)
  hands.received = m => {
    if (m.event === 'ready') { around(); panel.handsReady() }
    if (m.event === 'you') { if (m.used) panel.used(m.touched === true); if (bar.isVisible()) pointer() }
    // In its own window the page tells it, because there an input method may need this key.
    if (m.event === 'esc' && !m.inside) panel.escape()
  }
  hands.ended = () => { if (ending) return; if (tooOften.hands()) return panel.heard({ state: `The part that sees the screen keeps ending. Details are in hands.log in ${DATA}.` }); setTimeout(startHands, 700) }
  hands.start(script ? process.execPath : file, [...(script ? [file] : []), '--owner', String(process.pid)], script ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : cleanEnv(), join(DATA, 'hands.log'))
}

// ---------- shortcut, tray and menus ----------
function listenFor(keys: string): boolean {
  globalShortcut.unregisterAll()
  const name = keys.split('+').map(k => ({ ctrl: 'Control', alt: 'Alt', option: 'Alt', cmd: 'Command', shift: 'Shift' })[k] ?? k[0].toUpperCase() + k.slice(1)).join('+')
  if (test('OPENDIVE_TEST')) return true
  try { return globalShortcut.register(name, () => panel.toggle()) } catch { return false }
}
let busy = false, face: { idle: NativeImage; busy: NativeImage } | null = null
/** The page paints its head for the tray, in your colour. At work it wears its mask. */
function faces(v: any) {
  const image = (url: unknown) => nativeImage.createFromDataURL(typeof url === 'string' && url.startsWith('data:image/png;base64,') ? url : ''), a = image(v?.idle), b = image(v?.busy)
  if (a.isEmpty() || b.isEmpty()) return
  face = { idle: a, busy: b }; dress()
}
function dress() {
  if (!face || test('OPENDIVE_TEST')) return
  const i = busy ? face.busy : face.idle
  if (tray) return tray.setImage(i)
  tray = new Tray(i); tray.setToolTip('OpenDive')
  tray.on('click', () => panel.toggle()); tray.on('right-click', () => tray!.popUpContextMenu(menu('tray')))
}
function menu(which: string): Menu {
  const b = panel.b, go = (label: string, what: string, value: unknown = ''): MenuItemConstructorOptions => ({ label, click: () => panel.pressed(what, value) }), gap: MenuItemConstructorOptions = { type: 'separator' }
  const others = screen.getAllDisplays().filter(d => d.id !== home().id), can = !['setup', 'stuck', 'starting'].includes(phase(b))
  if (which === 'pet') return Menu.buildFromTemplate([{ label: 'Do a Trick', click: () => tell({ play: 'trick' }) }, { label: `Give ${b.me.name || 'It'} a Treat`, click: () => tell({ play: 'treat' }) }, { label: 'Swim Along while Working', type: 'checkbox', checked: b.me.swims, click: () => panel.pressed('me', { swims: !b.me.swims }) }, gap, go('Change…', 'page', 'look'), go('Remove', 'me', { pet: '' })])
  const list: MenuItemConstructorOptions[] = which === 'tray'
    ? [{ label: 'Talk', click: () => { panel.show(); panel.pressed('mic', 'on') } }, { label: 'Type…', click: () => { panel.show(); panel.pressed(can ? 'typing' : 'page') } }, { label: 'Show or Hide', click: () => panel.toggle() }, { ...go('Stop the Task', 'stop'), enabled: working(b) }]
    : can ? [go(b.mic ? 'Stop Listening' : 'Talk', 'mic', b.mic ? 'off' : 'on'), go('Type', 'typing'), ...(working(b) ? [go('Stop the Task', 'stop')] : [])] : []
  if (list.length) list.push(gap)
  list.push(go('Open the Window', 'page'), go('Settings…', 'page', 'settings'), go('Pet and Look…', 'page', 'look'))
  if (which === 'bar') {
    if (b.moved) list.push(go('Back to the Top', 'home'))
    if (others.length) list.push({ label: 'To the Other Screen', click: () => { kept.screen = others[0].id; kept.spot = null; panel.remember(kept.window, others[0].id); place(); tell({ play: 'rise' }) } })
    if (b.shapes.length) list.push(go('Clear the Drawings', 'clear'))
  }
  list.push(gap, ...(which === 'bar' ? [go('Hide', 'hide')] : []), go('Quit OpenDive', 'quit'))
  return Menu.buildFromTemplate(list)
}
app.on('before-quit', () => { ending = true })
app.on('will-quit', () => { globalShortcut.unregisterAll(); panel?.close(); ears?.close(); engine.stop(); hands.stop(); tray?.destroy() })
