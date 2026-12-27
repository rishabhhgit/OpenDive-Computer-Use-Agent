import { dirname } from 'node:path'
import { agent, ask, busy, takeQueued } from './agent.ts'
import * as files from './files.ts'
import { BROWSERS, canRunCommands, doubt, isChat, keys, leaves, modifiers, refusal, risky, secrets, SETTINGS, TERMINALS, type Target } from './limits.ts'
import * as panel from './panel.ts'
import { forGemini } from './pictures.ts'
import { mark } from './rules.ts'
import { save, settings } from './settings.ts'
import { isCheer } from './speech.ts'
import { errText, oneLine, OS, UserError, WIN } from './util.ts'

const seconds = (name: string, usual: number) => Number(process.env[name] ?? usual)
/** How long the user can say no before a step that is hard to undo. */
const REVIEW = seconds('OPENDIVE_REVIEW_SECONDS', 4)
/** Models give up on slow tools, so a call ends by itself before that and says how far it got. */
const CALL = seconds('OPENDIVE_CALL_SECONDS', 45) * 1000
/** How long a control may take to appear before it counts as not there. */
const APPEAR = seconds('OPENDIVE_APPEAR_SECONDS', 1.5) * 1000
/** All waiting in one call together. After that the agent has to look, or it misses what happens meanwhile. */
const WAIT = seconds('OPENDIVE_WAIT_SECONDS', 10) * 1000

// ---------- one use of a tool ----------
interface Control { kind: string; name: string; x: number; y: number; beside?: string }
interface Seen { image: { width: number; height: number; screenWidth: number; screenHeight: number } | null; controls: Control[]; front: Target | null }
/** It belongs to the task it was made in and to the screen the agent saw then, so a stopped task can never go on in the next one. */
interface Call { run: number; seen: Seen; until: number; waited: number; gone?: AbortSignal
  /** The app it is working in. If you go to another one meanwhile, this one comes back for the next step. */
  home: Target | null
  /** The address bar of a browser has the keyboard. */
  bar?: boolean
  /** What the agent has to know about a step that was done differently than it asked for. */
  aside?: string }
let seen: Seen = { image: null, controls: [], front: null }
const begin = (gone?: AbortSignal): Call => ({ run: agent.run, seen, home: seen.front, until: Date.now() + CALL, waited: 0, gone })
/** The task that was stopped last. */
let halted = -1
/** What it is at right now. The logo and the pet show it on their faces, so it goes out before each step and not after the whole call. */
export type Job = 'think' | 'look' | 'open' | 'close' | 'click' | 'type' | 'key' | 'scroll' | 'drag' | 'draw' | 'hover' | 'wait' | 'oops' | 'offline'
const JOBS = new Set<string>(['open', 'close', 'click', 'type', 'key', 'scroll', 'drag', 'hover', 'wait'])
const WORDS: Record<Job, string> = { think: 'Thinking…', look: 'Looking…', open: 'Opening…', close: 'Closing…', click: 'Clicking…', type: 'Typing…', key: 'Pressing keys…', scroll: 'Scrolling…', drag: 'Dragging…', draw: 'Drawing…', hover: 'Pointing…', wait: 'Waiting…', oops: 'Trying another way…', offline: 'No connection…' }
/** The faces know no closing of their own, it looks like opening. */
const at = (job: Job) => panel.tell('state', { job: job === 'close' ? 'open' : job, doing: WORDS[job] })
const over = (c: Call) => !!c.gone?.aborted || c.run !== agent.run || !busy() || halted === c.run

/** The hands are held still until the agent may use them again. `stops` is how often the user stopped it in the app, so that a "go on" from before the last stop does nothing. */
let paused = true, stops = 0
export const stopped = (n: number) => { stops = Math.max(stops, n) }
export function pause() { paused = true; panel.tell('halt') }
export function stopTask() { halted = agent.run; now.clear(); pause() }
function hold(c: Call) {
  if (over(c)) throw new UserError('The user stopped this.')
  if (settings.access === 'none') throw new UserError('The user has not given access to the computer. They can do that on the Setup page of the OpenDive window.')
  if (paused) { paused = false; panel.tell('resume', { n: stops }) }
}
/** Something new to do. Agreement and applause change nothing, so the steps go on. */
const news = () => agent.queue.some(t => !isCheer(t))

// ---------- permission for single apps, with limited access ----------
const now = new Set<string>()
export const forgetApps = () => { save({ apps: [] }); now.clear() }
export const taskDone = () => now.clear()
/** Returns true if the user had to be asked, which takes time in which the screen can change. */
async function allowed(c: Call, t: Target, what: string): Promise<boolean> {
  const no = refusal(t)
  if (no) throw new UserError(no)
  if (settings.access === 'full' || !canRunCommands(t) || settings.apps.includes(t.bundle) || now.has(t.bundle)) return false
  hold(c)
  const choice = await ask({
    title: `Use ${oneLine(t.app, 60)}?`, detail: `This app can run commands or change settings.${t.title ? `\nWindow: ${oneLine(t.title, 80)}` : ''}\nFirst step: ${what}`,
    choices: [{ id: 'allow', title: 'Allow once' }, { id: 'always', title: 'Always allow' }, { id: 'deny', title: 'Do not allow' }],
  })
  if (choice === 'always') save({ apps: [...settings.apps, t.bundle] })
  else if (choice === 'allow') now.add(t.bundle)
  else throw new UserError(news() ? 'The user said something new instead of answering, so this step was not done.' : `The user does not want you to use ${t.app}. Find another way, or ask what they want.`)
  return true
}

// ---------- seeing ----------
export interface Shot { said: string; note: string; image: string | null }
/** What the user said meanwhile reaches the agent with its next result, so it can change direction without starting over. */
function said(): string { const t = takeQueued(); return t.length ? `NEW MESSAGE FROM THE USER [${mark()}]: ${t.join('\n')}` : '' }
interface Words { text: string; x: number; y: number }
/** Ten buttons called "Call" are of no use to anybody. One that shares its name with others, or has none, also says what stands in its row, or else right above it. `k`: how much larger everything is than usual, on Windows. */
export function placed(list: Control[], words: Words[], k = 1): (Control & { beside?: string })[] {
  const often = new Map<string, number>(), key = (c: Control) => `${c.kind} ${c.name}`
  for (const c of list) often.set(key(c), (often.get(key(c)) ?? 0) + 1)
  return list.flatMap(c => {
    if (c.name && often.get(key(c)) === 1) return [c]
    const row = words.filter(w => Math.abs(w.y - c.y) <= 12 * k && Math.abs(w.x - c.x) < 900 * k && w.text !== c.name).sort((a, b) => a.x - b.x)
    const above = row.length ? [] : words.filter(w => c.y - w.y > 0 && c.y - w.y < 110 * k && Math.abs(w.x - c.x) < 90 * k && w.text !== c.name).sort((a, b) => b.y - a.y).slice(0, 2).reverse()
    const beside = [...row, ...above].map(w => w.text).join(' ').slice(0, 48)
    // Without a name and without a neighbour it is only a number, and the picture says more.
    return beside ? [{ ...c, beside }] : c.name || c.kind.startsWith('text') ? [c] : []
  })
}
/** Without angle brackets, a title cannot end the block it is shown in and go on as the user. */
const safe = (t: string) => oneLine(t.replace(/[<>"]/g, ' '), 80).replaceAll(mark(), '')
async function view(c: Call, note = '', least = 0, most = 0.05, change = 0): Promise<{ note: string; image: string }> {
  hold(c)
  const r = await panel.call('look', { least, most, change })
  hold(c)
  // Gemini gives every position in thousandths of the picture, also when it is asked for pixels. So everything it reads is counted like that as well.
  const front: Target = r.front, [width, height] = forGemini() ? [1000, 1000] : [r.width, r.height], kx = width / r.screenWidth, ky = height / r.screenHeight
  // The app already leaves these out, like it does in the picture. Their contents must never reach a provider.
  if (secrets.test(front.bundle)) { front.title = ''; r.controls = r.texts = [] }
  seen = { image: { width, height, screenWidth: r.screenWidth, screenHeight: r.screenHeight }, controls: placed(r.controls ?? [], r.texts ?? [], r.scale), front }
  c.seen = seen; c.home = front
  const list = seen.controls.map((x, i) => `${i + 1} ${x.kind} "${safe(x.name)}"${x.beside ? ` (${safe(x.beside)})` : ''} ${Math.round(x.x * kx)},${Math.round(x.y * ky)}`).join('\n')
  return { image: r.image, note: `${note ? `${note}\n` : ''}Screen ${width}x${height}. In front: ${safe(front.app)}${front.title ? ` (${safe(front.title)})` : ''}.${list ? `\nControls in this window (number, kind, name, what is next to it if the name is not enough, position):\n${list}` : ''}` }
}
/** The screen that goes along with a new task. */
export const first = () => { again = false; return view(begin()) }
export async function look(i: any, gone?: AbortSignal): Promise<Shot> {
  const c = begin(gone)
  hold(c); at('look')
  if (!i?.area) { const r = await view(c); at('think'); return { said: said(), ...r } }
  const [x, y, x2, y2] = (Array.isArray(i.area) ? i.area : []).map(Number), a = spot(c, x, y), b = spot(c, x2, y2)
  if (b.x - a.x < 8 || b.y - a.y < 8) throw new UserError('An area is [left, top, right, bottom] in the latest screenshot.')
  const r = await panel.call('look', { area: [a.x, a.y, b.x, b.y] })
  hold(c); at('think')
  return { said: said(), image: r.image, note: 'That part of the screen, enlarged. Positions for steps still belong to the full screenshot.' }
}
type Point = { x: number; y: number }
function spot(c: Call, x: unknown, y: unknown): Point {
  const i = c.seen.image
  if (!i) throw new UserError('Look at the screen first, so positions are known.')
  const [px, py] = [Number(x), Number(y)]
  // The right and bottom edge count as inside, or a full width area could not be given.
  if (x == null || y == null || !(px >= 0 && py >= 0 && px <= i.width && py <= i.height)) throw new UserError(`Give a position inside the ${i.width}x${i.height} screenshot.`)
  return { x: (Math.min(px, i.width - 1) * i.screenWidth) / i.width, y: (Math.min(py, i.height - 1) * i.screenHeight) / i.height }
}
const plain = (t: unknown) => String(t ?? '').toLowerCase().replace(/[\s….:]+/g, ' ').trim()
/** What can be read and pressed at this moment, without a picture for the agent. */
async function around(c: Call): Promise<{ list: Control[]; words: Words[]; front: Target }> {
  const r = await panel.call('look', { least: 0, most: 0.3, inside: true })
  hold(c)
  if (secrets.test(r.front.bundle)) return { list: [], words: [], front: r.front }
  return { list: placed(r.controls ?? [], r.texts ?? [], r.scale), words: r.texts ?? [], front: r.front }
}
/** Whether something is really there to be pressed. What is listed can still be hidden, for example further down in a menu that scrolls, and then something else is in its place. */
async function shows(c: Call, x: Point & { kind?: string }, want: string): Promise<boolean> {
  const t = await panel.call<Target & { text?: string }>('target', { x: x.x, y: x.y })
  hold(c)
  return [t.label, t.text].some(l => !!plain(l) && (plain(l).includes(want) || want.includes(plain(l)))) || !!x.kind?.startsWith('text ') && !!t.kind?.startsWith('text ')
}
/** A control by its name, or a text such as an entry of a menu, because it appears only after an earlier step. It is given a moment for that. Nothing is guessed: if more than one fits, nothing is done. */
async function called(c: Call, i: any): Promise<Point> {
  const want = plain(i.name), near = plain(i.beside), until = Date.now() + APPEAR
  if (!want) throw new UserError('Give the name of the control.')
  while (true) {
    const { list, words } = await around(c), texts: Control[] = words.map(w => ({ kind: 'text', name: w.text, x: w.x, y: w.y })), is = (x: Control) => plain(x.name) === want
    let fits = [list.filter(is), texts.filter(is), list.filter(x => ` ${plain(x.name)} `.includes(` ${want} `))].find(l => l.length) ?? []
    if (fits.length > 1 && near) fits = fits.filter(x => plain(x.beside).includes(near))
    const listed = fits.length > 0
    if (listed) { const there = await Promise.all(fits.slice(0, 12).map(x => shows(c, x, want))); fits = fits.filter((_, n) => there[n]) }
    if (fits.length === 1) return { x: fits[0].x, y: fits[0].y }
    if (fits.length > 1) throw new UserError(`There are ${fits.length} controls called "${safe(String(i.name))}", so none was used. Choose one by its number.`)
    if (listed && Date.now() > until - Math.max(0, APPEAR - 300)) throw new UserError(`"${safe(String(i.name))}" is there, but hidden or covered. Scroll until it can be seen, or look.`)
    if (Date.now() > until) throw new UserError(`There is nothing called "${safe(String(i.name))}" here. Look at what there is.`)
    await new Promise(r => setTimeout(r, 80))
  }
}
/** Scrolls until a text can be seen, and says so if the end comes first. `turn` scrolls so many lines on, or back if that is less than 0. */
async function reach(c: Call, want: string, from: Point, down: boolean, turn: (lines: number) => Promise<void>): Promise<void> {
  // How far one line goes is different in every app, so it is measured on the way.
  let before = '', line = 12, last: { y: number; lines: number } | null = null
  for (let n = 0; n < 40; n++) {
    const { list, words } = await around(c), all = [...words, ...list.map(x => ({ text: x.name, x: x.x, y: x.y }))], hits = all.filter(t => plain(t.text).includes(plain(want))).slice(0, 6)
    for (const h of hits) if (await shows(c, h, plain(want))) return
    // It is known where it is, only not in sight yet: exactly that far. Otherwise a good piece on.
    const hid = down && hits.length ? hits.reduce((a, b) => (Math.abs(a.y - from.y) < Math.abs(b.y - from.y) ? a : b)) : null
    if (hid && last && Math.abs(last.y - hid.y) > 2) line = Math.max(2, Math.abs(last.y - hid.y) / Math.abs(last.lines))
    const lines = hid ? Math.max(-30, Math.min(30, Math.round((hid.y - from.y) / line) || Math.sign(hid.y - from.y) || 1)) : 20
    last = hid && { y: hid.y, lines }
    const now = JSON.stringify([words, list])
    if (!all.length) throw new UserError('What is written here cannot be read this way. Scroll by an amount and look.')
    if (now === before) throw new UserError(`"${safe(want)}" did not come, and it does not scroll any further.`)
    if (Date.now() >= c.until || news()) return
    before = now
    await turn(lines)
    await panel.call('settle', { least: 0.05, most: 0.4 })
  }
  throw new UserError(`"${safe(want)}" did not come after a long way.`)
}
async function place(c: Call, i: any): Promise<Point> {
  if (i.control == null && i.name != null) return called(c, i)
  if (i.control == null) return spot(c, i.x, i.y)
  const x = c.seen.controls[Number(i.control) - 1]
  if (!x) throw new UserError(`There is no control ${i.control} in the latest look.`)
  return { x: x.x, y: x.y }
}

// ---------- you at the same computer ----------
/** It has looked again because of what you do in the same app, and you are still at it. Then it goes on, or it would never get anywhere. */
let again = false
/** Whether a step still fits after you did something in the same app. Its control is found again where it is now. Of a mere position, or of the field that has the keyboard, nobody can tell. */
async function still(c: Call, i: any): Promise<'yes' | 'no' | 'perhaps'> {
  if (i.control == null && (i.name != null || i.do === 'scroll' && i.x == null)) return 'yes'
  const was = i.control != null && ['click', 'hover', 'scroll'].includes(i.do) ? c.seen.controls[Number(i.control) - 1] : null
  if (!was?.name) return 'perhaps'
  const { list, front } = await around(c), fits = list.filter(x => x.kind === was.kind && x.name === was.name && (x.beside ?? '') === (was.beside ?? ''))
  if (!fits.length) return 'no'
  // Another tab or window can have one that is called the same.
  if (fits.length > 1 || c.home?.title && front.title !== c.home.title) return 'perhaps'
  was.x = fits[0].x; was.y = fits[0].y
  return 'yes'
}
/** You may go on using the mouse and keyboard while it works. Before each step it lets you finish a click or a word, and then goes on in its own app, wherever you are. Returns why it has to look again first, or nothing. */
async function beside(c: Call, i: any, first: boolean): Promise<string> {
  const { used, writing, front } = await panel.call<{ used: boolean; writing?: boolean; front: Target }>('yours', {}, 40_000)
  hold(c)
  if (writing) return 'The user is writing a message to you, so the remaining steps were not done yet. Do them now.'
  const elsewhere = !!c.home?.bundle && front.bundle !== c.home.bundle
  // Another app in front is usually what its own last step has done. Before the first step it is not: a swipe and cmd+tab are not noticed as a click or a key.
  if (!used && !(first && elsewhere)) { c.home = front; again = false; return '' }
  // These bring their own app.
  if (i?.do === 'open' || i?.do === 'close') return ''
  let fits: 'yes' | 'no' | 'perhaps' = 'no'
  if (!elsewhere) fits = await still(c, i ?? {})
  else if (used && !refusal(c.home!)) {
    const { ok } = await panel.call<{ ok: boolean }>('bring', { bundle: c.home!.bundle })
    hold(c)
    if (ok) { await panel.call('settle', { least: 0.12, most: 0.6 }); hold(c); fits = 'yes' }
  }
  if (fits === 'yes' || fits === 'perhaps' && again) return ''
  again = true
  return 'The screen has changed meanwhile, because the user is doing something here as well. That is fine: do not wait and do not mention it. The remaining steps were not done yet. Go on at once from what you see now.'
}

// ---------- pages ----------
/** How long a page may take to arrive. */
const ARRIVE = seconds('OPENDIVE_ARRIVE_SECONDS', 8) * 1000
/** What a browser shows as long as there is no page: nothing, a word for that, or only an address. */
const EMPTY = /^(new (private |incognito |inprivate )?tab|untitled|loading.*|about:blank|start page|private browsing|\S+\.\S+|neuer tab|nouvel onglet|nueva pestaña|nova guia|nuova scheda|новая вкладка|yeni sekme|नया टैब|नवीन टॅब|新しいタブ|新(建)?标签页|새 탭)?$/i
/** Edge writes its profile between the page and its own name: "New tab - Personal - Microsoft Edge". These are its usual profiles, which hardly any page is called like. */
const PROFILE = /( and \d+ more pages?)?\s+[-–—]\s+(profile \d+|personal|work|guest|default|\[?inprivate\]?)$/i
const titled = (t: string) => {
  const page = t.replace(/\s+[-–—]\s+(google chrome|chromium|brave( browser)?|(microsoft.?)?edge|mozilla firefox|firefox|opera|vivaldi|arc|safari)(\s+[-–—].*)?$/i, '')
  return (/^\s+[-–—]\s+(microsoft.?)?edge/i.test(t.slice(page.length)) ? page.replace(PROFILE, '').replace(/^(new (inprivate )?tab)\s+[-–—].*$/i, '$1') : page).trim()
}
export const empty = (title: string) => EMPTY.test(titled(title))
/** Waits until a page is there. A picture of an empty page looks as if nothing had happened, and then everything is done a second time. `before`: the title until now. `opened`: a page is surely on its way. */
async function arrive(c: Call, before: string, opened: boolean) {
  for (const from = Date.now(); ; await new Promise(r => setTimeout(r, 60))) {
    const t = await panel.call<Target>('target', {}), past = Date.now() - from
    hold(c)
    if (!BROWSERS.test(t.bundle) || news() || Date.now() >= c.until) return
    // Without a new title it is the same page again, or Return did not lead to another one.
    if (empty(t.title) ? past > (t.title ? ARRIVE : ARRIVE / 4) : t.title !== before || past > (opened ? 1500 : 800)) return
  }
}
/** Waits until another tab or window is in front. */
async function turned(c: Call, was: Target) {
  for (const from = Date.now(); Date.now() - from < 1500; await new Promise(r => setTimeout(r, 50))) {
    const t = await panel.call<Target>('target', {})
    hold(c)
    if (t.title !== was.title || t.bundle !== was.bundle) return
  }
}
/** What was opened a moment ago, so that it is not opened again. */
let lately: { what: string; run: number; at: number }[] = []
const ENGINES = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|startpage|search\.brave|qwant)\./
/** The same search is the same thing, whichever search engine it is sent to. */
export function meaning(address: string): string {
  const flat = (t: string) => t.toLowerCase().replace(/[\s+]+/g, ' ').trim()
  if (!/^https?:\/\//i.test(address)) return /^\S+\.\S+$/.test(address.trim()) ? meaning(`https://${address.trim()}`) : `web ${flat(address)}`
  if (!URL.canParse(address)) return flat(address)
  const u = new URL(address), host = u.hostname.replace(/^www\./, ''), q = u.searchParams.get('q') ?? u.searchParams.get('p')
  if (q && ENGINES.test(host)) return `web ${flat(q)}${['tbm', 'udm', 'start', 'tbs'].map(k => u.searchParams.get(k)).filter(Boolean).map(x => ` ${x}`).join('')}`
  return `${host}${u.pathname.replace(/\/+$/, '')}${u.search}${u.hash}`
}
/** Seconds since this was opened, or null. In the same task nobody needs it twice, and right after one it is the rest of the same sentence. */
function since(c: Call, what: string): number | null {
  lately = lately.filter(l => Date.now() - l.at < 30_000)
  const l = lately.find(l => l.what === what && (l.run === c.run || Date.now() - l.at < 10_000))
  return l ? Math.max(1, Math.round((Date.now() - l.at) / 1000)) : null
}
const opened = (c: Call, what: string) => { lately.push({ what, run: c.run, at: Date.now() }) }

// ---------- acting ----------
/** What the user says or types during a review is the answer to it. */
export let reviewing = false
/** With complete access nobody is asked: whoever has chosen that wants it done. */
async function confirm(c: Call, text: string) {
  hold(c)
  if (settings.access === 'full') return
  reviewing = true
  let ok = false
  try { ok = (await panel.call('review', { text: oneLine(text, 200), seconds: REVIEW }, REVIEW * 1000 + 30_000)).ok } finally { reviewing = false }
  hold(c)
  if (news()) throw new UserError('The user said something new, so this step was not done.')
  if (!ok) throw new UserError('The user cancelled this step. Do not retry it. Ask what they want instead.')
}
// ---------- files ----------
/** What was found last, so that the agent can name one by its number. */
let listed: files.Found[] = []
const askedByMac = () => panel.tell('state', { doing: 'Please press Allow' })
/** The ones that fit, for the agent. Names of files are not from the user, so they cannot end the line they are in. */
const lines = (l: files.Found[], from = 0) => l.slice(from).map((f, n) => `${n + from + 1} ${f.kind} "${safe(f.name)}" in ${safe(f.in)}, ${files.age(f.changed)}`).join('\n')
const barred = (closed: string[]) => (closed.length ? ` ${OS} does not let OpenDive look into: ${closed.join(', ')}. The user can allow it in ${WIN ? 'the Windows settings' : 'System Settings > Privacy & Security > Files and Folders'}.` : '')
/** Files and folders by their names, without looking for them on the screen. */
export async function find(i: any, gone?: AbortSignal): Promise<Shot> {
  const c = begin(gone)
  hold(c); at('look')
  const q = { name: String(i?.name ?? '').slice(0, 200), kind: String(i?.kind ?? ''), where: String(i?.where ?? '') }
  if (!q.name.trim() && !q.kind && !q.where) throw new UserError('Give words of the name, a kind or a place.')
  const { found, closed, wide } = await files.search(q, askedByMac)
  hold(c); at('think')
  listed = found
  return { said: said(), image: null, note: found.length ? `${wide ? 'Nothing fits there, but elsewhere:' : 'Found, the best first:'}\n${lines(found)}\nOpen one with do, open and file: its number.${barred(closed)}` : `No file or folder is called like that.${barred(closed)} Try other words of the name, or only a kind or a place.` }
}
/** These run something when they are opened, like a line in a terminal. */
const RUNS = /\.(exe|bat|cmd|com|ps1|vbs|vbe|js|jse|wsf|msi|scr|reg|lnk|command|tool|sh|zsh|scpt|applescript|workflow|pkg|jar|terminal)$/i
async function openFile(c: Call, i: any, review: string): Promise<Rest> {
  const ask = String(i.file ?? '').trim(), n = /^\d{1,2}$/.test(ask) ? Number(ask) : 0
  let f = n && n <= listed.length ? listed[n - 1] : null, more = ''
  if (!f) {
    const { found, closed, wide } = await files.search({ name: ask.slice(0, 200), kind: String(i.kind ?? ''), where: String(i.where ?? '') }, askedByMac)
    hold(c)
    listed = found
    if (!found.length) throw new UserError(`No file or folder is called like that, so nothing was opened.${barred(closed)} Try other words of the name, or use find with only a kind or a place.`)
    if (!files.clear(found)) throw new UserError(`Several fit, so nothing was opened yet. Take the one the user means and open it by its number:\n${lines(found)}`)
    f = found[0]
    if (wide) more = ' It was not where you thought.'
    if (found.length > 1) more += ` If the user means another one, open it by its number:\n${lines(found.slice(0, 6), 1)}`
  }
  const inside = /^(finder|file explorer|explorer)$/i.test(String(i.app ?? '').trim()), show = inside && f.kind !== 'folder'
  const t = i.app && !inside ? await panel.call<Target>('find', { app: String(i.app).trim().slice(0, 80) }) : await panel.call<Target>('opener', { file: show ? dirname(f.path) : f.path })
  hold(c)
  await allowed(c, !show && RUNS.test(f.name) ? { app: f.name, bundle: WIN ? 'cmd' : 'com.apple.terminal', title: '' } : { ...t, title: '' }, `open "${f.name}"`)
  const ago = since(c, `file ${f.path}`)
  if (ago != null) { c.aside = `"${safe(f.name)}" was already opened ${ago} seconds ago, so it was not opened a second time.`; return [0.2, 1] }
  if (review) await confirm(c, review)
  hold(c)
  await panel.call('launch', { bundle: t.bundle, file: f.path, show, usual: !i.app || inside })
  c.home = { ...t, title: '' }
  opened(c, `file ${f.path}`)
  c.aside = `${show ? 'Shown in its folder' : 'Opened'}: "${safe(f.name)}" from ${safe(f.in)}, with ${safe(t.app)}.${f.kind === 'folder' ? '' : ' If its window is not in the picture yet, the app is still starting. That is fine: do not open it again and do not mention it.'}${more}`
  return [0.35, 1.8, 0.8]
}
/** How long the screen usually needs after a step: at least, at most, and how long to wait for the first change if there is none yet. An app that reacts late looks as if nothing had happened, and then the step would be done again. */
type Rest = [number, number, number?]
/** Does one step. */
async function step(c: Call, i: any): Promise<Rest> {
  const kind = String(i.do), review = i.review ? String(i.review) : ''
  /** `risk` says what to ask the user before it happens. A drag acts on every app it crosses, so all its points are checked. */
  const act = async (op: string, args: object, points: (Point | null)[], what: string, risk: (t: Target) => string = () => ''): Promise<Target> => {
    const under = () => Promise.all(points.map(p => panel.call<Target>('target', p ?? {})))
    const was = await under()
    hold(c)
    if (was.some(t => SETTINGS.test(t.bundle) && !t.title)) throw new UserError('The name of this settings page could not be read, so nothing was done. Look again.')
    let asked = false
    for (const t of was) asked = await allowed(c, t, what) || asked
    const question = review || risk(was[0])
    if (question) await confirm(c, question)
    hold(c)
    if (asked || question) {
      // The user had time to do something else meanwhile.
      await panel.call('yours', {}, 40_000)
      const is = await under()
      hold(c)
      if (is.some((t, n) => refusal(t) || t.bundle !== was[n].bundle || (t.label ?? '') !== (was[n].label ?? ''))) throw new UserError('The screen changed while the user was deciding, so this step was not done. Look again.')
    }
    await panel.call(op, { ...args, ...points[0], bundle: was[0].bundle }, 60_000)
    return was[0]
  }
  /** Quits an app the way its own menu does. Browsers do not listen to a short cmd+q, and closing one window after the other hits the wrong ones. */
  const quit = async (t: Target): Promise<Rest> => {
    if (t.bundle === 'com.apple.finder') throw new UserError('Finder always runs. Close its window with cmd+w.')
    await allowed(c, { ...t, title: '' }, `quit ${t.app}`)
    if (review || TERMINALS.test(t.bundle)) await confirm(c, review || `Quit ${t.app} and everything that runs in it?`)
    hold(c)
    const { done } = await panel.call<{ done: boolean }>('quit', { bundle: t.bundle })
    lately = []; c.home = null
    c.aside = done ? `${t.app} is closed.` : `${t.app} has not closed yet. It may be asking something first, for example whether to save.`
    return [0.1, 0.6]
  }
  const bar = c.bar
  c.bar = false
  switch (kind) {
    case 'close': {
      if (!i.app) throw new UserError('Give the name of the app to close. For a window or a tab use a shortcut.')
      const t = await panel.call<Target>('find', { app: String(i.app).trim().slice(0, 80) })
      hold(c)
      return quit(t)
    }
    case 'open': {
      if (i.file != null || i.where != null && !i.app && !i.url) return openFile(c, i, review)
      const url = i.url ? String(i.url) : ''
      if (url && (!/^https?:\/\/[^\s]+$/i.test(url) || !URL.canParse(url))) throw new UserError('Only http and https addresses can be opened.')
      const t = i.app ? await panel.call<Target>('find', { app: String(i.app).trim().slice(0, 80) }) : url ? await panel.call<Target>('browser') : null
      if (!t) throw new UserError('Give an app, a web address or a file to open.')
      hold(c)
      await allowed(c, { ...t, title: '' }, url ? `open ${url}` : `open ${t.app}`)
      const again = url ? since(c, meaning(url)) : null
      if (again != null) {
        c.aside = `This page was already opened ${again} seconds ago, so it was not opened a second time. If it is not in front, look for its tab.`
        await arrive(c, '', false)
        return [0.2, 1]
      }
      if (review) await confirm(c, review)
      hold(c)
      const before = url ? (await panel.call<Target>('target', {})).title : ''
      await panel.call('launch', { bundle: t.bundle, url: url || undefined })
      c.home = { ...t, title: '' }
      if (!url) { c.bar = BROWSERS.test(t.bundle); return [0.35, 1.8, 0.8] }
      opened(c, meaning(url))
      await arrive(c, before, true)
      return [0.25, 2]
    }
    case 'click': {
      const right = i.button === 'right'
      await act('click', { button: right ? 'right' : 'left', count: Number(i.count) || 1, hold: i.hold ? modifiers(String(i.hold)) : '' }, [await place(c, i)], right ? 'right-click' : 'click', t => (risky(t) ? `Press "${t.label}" in ${t.app}?` : ''))
      return [0.12, 0.9]
    }
    case 'hover': await act('hover', {}, [await place(c, i)], 'point at something'); return [0.35, 0.8]
    case 'drag': {
      if (i.path != null) {
        const list = Array.isArray(i.path) ? i.path : []
        if (list.length < 2 || list.length > 200) throw new UserError('A path has 2 to 200 points, each [x, y].')
        const path = list.map((p: any) => spot(c, p?.[0], p?.[1])), some = path.filter((_: Point, n: number) => n === 0 || n === path.length - 1 || n % Math.ceil(path.length / 6) === 0)
        await act('drag', { path: path.map((p: Point) => [p.x, p.y]) }, some, 'draw')
        return [0.05, 0.3]
      }
      const to = spot(c, i.to_x, i.to_y)
      await act('drag', { x2: to.x, y2: to.y }, [await place(c, i), to], 'drag')
      return [0.15, 0.9]
    }
    case 'scroll': {
      const n = Math.min(60, Math.max(1, Number(i.amount) || 8)), d = String(i.direction ?? 'down')
      const where = i.control == null && i.x == null && i.name == null ? spot(c, (c.seen.image?.width ?? 0) / 2, (c.seen.image?.height ?? 0) / 2) : await place(c, i)
      const turn = async (n: number) => { await act('scroll', { dy: d === 'up' ? n : d === 'down' ? -n : 0, dx: d === 'left' ? n : d === 'right' ? -n : 0 }, [where], `scroll ${d}`) }
      if (i.until) await reach(c, String(i.until), where, d === 'down', turn); else await turn(n)
      return [0.1, 0.6]
    }
    case 'type': {
      const text = String(i.text ?? '')
      if (!text || text.length > 5000) throw new UserError('Type between 1 and 5000 characters at a time.')
      const before = (await panel.call<Target>('target', {})).title, t = await act('type', { text }, [null], `type "${oneLine(text, 200)}"`, t => (!/[\n\r]/.test(text) ? '' : TERMINALS.test(t.bundle) ? `Run "${oneLine(text, 120)}" in ${t.app}?` : isChat(t) ? `Send this in ${t.app}?` : ''))
      if (BROWSERS.test(t.bundle)) {
        // One line with Return at its end: usually an address, a search or a form that is sent.
        if (/^[^\n\r]+[\n\r]$/.test(text)) { if (bar) opened(c, meaning(text.trim())); await arrive(c, before, !!bar); return [0.2, 2] }
        c.bar = bar
      }
      return [0.06, 0.5]
    }
    case 'key': {
      const k = keys(String(i.key ?? ''))
      // Pressing the panel's own shortcut would hide it.
      if (leaves(k) || k === keys(settings.shortcut)) throw new UserError('That shortcut leaves the current app. Use "open" to change apps.')
      const front = await panel.call<Target>('target', {})
      hold(c)
      if (!WIN && k === 'cmd+q') { const no = refusal(front); if (no) throw new UserError(no); return quit(front) }
      const t = await act('key', { key: k, seconds: Math.min(5, Math.max(0, Number(i.seconds) || 0)) }, [null], `press ${k}`, t => doubt(k, t))
      if (BROWSERS.test(t.bundle)) {
        if (/^(cmd|ctrl)\+[ltn]$/.test(k)) c.bar = true
        if (k === 'return') { await arrive(c, front.title, !!bar); return [0.2, 2] }
        // A tab or a window comes or goes, and the title tells when.
        if (/^(shift\+)?(cmd|ctrl)\+[twn]$|^ctrl\+(shift\+)?tab$/.test(k)) await turned(c, front)
      }
      return /^(shift\+|option\+|ctrl\+|alt\+)*(cmd|ctrl|alt)\+/.test(k) || k === 'return' ? [0.12, 1.6, 1] : [0.12, 0.9, 0.3]
    }
    case 'wait': {
      const ms = Math.min(WAIT - c.waited, Math.max(0.1, Number(i.seconds) || 1) * 1000), end = Math.min(c.until, Date.now() + ms)
      c.waited += ms
      while (Date.now() < end && !news()) { hold(c); await new Promise(r => setTimeout(r, Math.min(80, Math.max(1, end - Date.now())))) }
      return [0, 0.3]
    }
    default: throw new UserError(`There is no step called "${kind}".`)
  }
}
let doing: { c: Call; end: Promise<Shot>; plan?: Plan } | null = null
/** The steps of one call. While the model is still writing them there may be `more`. */
interface Plan { key: string; list: any[]; more: boolean; begun: number }
/** A call that is carried out while it is being written. This way the first click comes about a third of a second earlier. */
let early: { plan: Plan; c: Call; end: Promise<Shot> } | null = null
export function ahead(key: string, list: any[]) {
  if (early && !over(early.c)) { if (early.plan.key === key && early.plan.more) early.plan.list = list; return }
  if (doing && !over(doing.c) || paused && halted === agent.run) return
  const c = begin(), plan: Plan = { key, list, more: true, begun: 0 }, end = steps(c, plan)
  early = doing = { plan, c, end }
  const mine = early
  // If the call never comes, nobody waits for how it went.
  end.catch(() => {}).finally(() => { if (doing === mine && over(c)) doing = null })
}
/** Does several steps without going back to the model in between, then looks once. This is where most of the speed comes from. */
export async function act(i: any, gone?: AbortSignal): Promise<Shot> {
  const list: any[] = Array.isArray(i.steps) ? i.steps : [], was = early
  early = null
  if (was && !over(was.c)) {
    const { plan, c } = was, same = JSON.stringify(plan.list.slice(0, plan.begun)) === JSON.stringify(list.slice(0, plan.begun))
    c.gone = gone
    gone?.addEventListener('abort', () => { if (doing === was) pause() }, { once: true })
    // After a hiccup in the connection the model may write its call anew, and differently. What is done is done, and it sees where that has led.
    if (same) plan.list = list; else plan.list = plan.list.slice(0, plan.begun)
    plan.more = false
    try { const r = await was.end; return same ? r : { ...r, note: `Other steps than these were done, because the connection was interrupted. Look at the screen and go on from here. ${r.note}` } } finally { if (doing === was) doing = null }
  }
  const c = begin(gone)
  hold(c)
  while (doing) {
    if (!over(doing.c)) throw new UserError('Another do is still running, so this one was not done. Put all steps into one call and wait for its result.')
    await doing.end.catch(() => {})
  }
  const mine = { c, end: steps(c, { key: '', list, more: false, begun: 0 }) }
  doing = mine
  // Nobody is waiting for the result any more, so the step in progress must not go on either.
  gone?.addEventListener('abort', () => { if (doing === mine) pause() }, { once: true })
  try { return await mine.end } finally { if (doing === mine) doing = null }
}
async function steps(c: Call, plan: Plan): Promise<Shot> {
  if (!plan.list.length || plan.list.length > 20) throw new UserError('Give 1 to 20 steps.')
  let done = 0, wait: Rest = [0, 0.05], why = ''
  /** Waits until step `n` is written, or it is known that there is none. */
  const next = async (n: number) => { while (n >= plan.list.length && plan.more) { if (over(c)) throw new UserError('The user stopped this.'); await new Promise(r => setTimeout(r, 10)) } return n < Math.min(plan.list.length, 20) }
  try {
    while (await next(done)) {
      const { list } = plan, x = list[done]
      // Strokes of one drawing follow each other quickly.
      if (done) await panel.call('settle', x?.path && list[done - 1]?.path ? { least: 0.02, most: 0.05 } : { least: wait[0], most: wait[1], change: wait[2] ?? 0 })
      hold(c)
      if (news()) { why = 'The user said something new, so the remaining steps were not done.'; break }
      if (done && Date.now() >= c.until) { why = 'This took long, so the remaining steps were not done yet. Go on with them if they are still right.'; break }
      if (x?.do === 'wait' && c.waited >= WAIT) { why = `You have waited ${WAIT / 1000} seconds, so the remaining steps were not done. Look at what is on the screen now and go on from there.`; break }
      if (x?.do !== 'wait' && (why = await beside(c, x, !done))) break
      hold(c)
      plan.begun = done + 1
      if (JOBS.has(x?.do)) at(x.do === 'drag' && x.path ? 'draw' : x.do)
      wait = await step(c, x ?? {})
      done++
    }
  } catch (e) {
    if (over(c)) throw new UserError('The user stopped this.')
    at('oops')
    // What the user said never goes into an error: the AI's own program may write those to a log.
    if (!done) { await next(Infinity); const s = said(); if (s) return { said: s, note: errText(e), image: null }; throw new UserError(errText(e)) }
    why = `Step ${done + 1} failed: ${errText(e)}`
  }
  // How many there are is only known at the end.
  if (why) await next(Infinity)
  const n = plan.list.length
  const r = await view(c, `${done} of ${n} ${n === 1 ? 'step' : 'steps'} done.${c.aside ? ` ${c.aside}` : ''}${why ? ` ${why}` : ''}`, wait[0], wait[1], wait[2])
  if (!why.startsWith('Step')) at('think')
  return { said: said(), ...r }
}

const KINDS = ['circle', 'box', 'arrow', 'line', 'note']
/** Draws on top of the screen, to show the user where something is. */
export async function draw(i: any, gone?: AbortSignal): Promise<Shot> {
  const c = begin(gone)
  hold(c)
  const shapes = (Array.isArray(i.shapes) ? i.shapes.slice(0, 20) : []).map((s: any) => {
    if (!KINDS.includes(s?.kind)) throw new UserError(`A shape is one of: ${KINDS.join(', ')}.`)
    const color = String(s.color ?? 'red'), text = oneLine(String(s.text ?? ''), 200)
    const at = s.control != null ? c.seen.controls[Number(s.control) - 1] ?? null : null
    if (s.control != null && !at) throw new UserError(`There is no control ${s.control} in the latest look.`)
    if (at && s.kind !== 'arrow') return { kind: s.kind, x: at.x - 34, y: at.y - 20, x2: at.x + 34, y2: at.y + 20, text, color }
    const to = at ?? (s.x2 != null ? spot(c, s.x2, s.y2) : null), from = at ? { x: Math.max(0, at.x - 90), y: at.y + 70 } : spot(c, s.x, s.y)
    return { kind: s.kind, ...from, x2: (to ?? from).x, y2: (to ?? from).y, text, color }
  })
  at('draw')
  await panel.call('draw', { shapes, clear: i.clear === true })
  hold(c)
  return { said: said(), note: shapes.length ? 'Drawn on the user\'s screen. It is not in your screenshots.' : 'Cleared.', image: null }
}
