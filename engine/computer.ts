import { agent, ask, busy, takeQueued } from './agent.ts'
import { canRunCommands, doubt, isChat, keys, leaves, modifiers, refusal, risky, secrets, SETTINGS, TERMINALS, type Target } from './limits.ts'
import * as panel from './panel.ts'
import { mark } from './rules.ts'
import { save, settings } from './settings.ts'
import { isCheer } from './speech.ts'
import { errText, oneLine, UserError } from './util.ts'

const seconds = (name: string, usual: number) => Number(process.env[name] ?? usual)
/** How long the user can say no before a step that is hard to undo. */
const REVIEW = seconds('OPENDIVE_REVIEW_SECONDS', 4)
/** Models give up on slow tools, so a call ends by itself before that and says how far it got. */
const CALL = seconds('OPENDIVE_CALL_SECONDS', 45) * 1000
/** All waiting in one call together. After that the agent has to look, or it misses what happens meanwhile. */
const WAIT = seconds('OPENDIVE_WAIT_SECONDS', 10) * 1000

// ---------- one use of a tool ----------
interface Control { kind: string; name: string; x: number; y: number }
interface Seen { image: { width: number; height: number; screenWidth: number; screenHeight: number } | null; controls: Control[] }
/** It belongs to the task it was made in and to the screen the agent saw then, so a stopped task can never go on in the next one. */
interface Call { run: number; seen: Seen; until: number; waited: number; gone?: AbortSignal }
let seen: Seen = { image: null, controls: [] }
const begin = (gone?: AbortSignal): Call => ({ run: agent.run, seen, until: Date.now() + CALL, waited: 0, gone })
/** The task that was stopped last. */
let halted = -1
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
/** Without angle brackets, a title cannot end the block it is shown in and go on as the user. */
const safe = (t: string) => oneLine(t.replace(/[<>"]/g, ' '), 80).replaceAll(mark(), '')
async function view(c: Call, note = '', least = 0, most = 0.05): Promise<{ note: string; image: string }> {
  hold(c)
  const r = await panel.call('look', { least, most })
  hold(c)
  const front: Target = r.front, k = r.width / r.screenWidth
  // The app already leaves these out, like it does in the picture. Their contents must never reach a provider.
  if (secrets.test(front.bundle)) { front.title = ''; r.controls = [] }
  seen = { image: { width: r.width, height: r.height, screenWidth: r.screenWidth, screenHeight: r.screenHeight }, controls: r.controls ?? [] }
  c.seen = seen
  const list = seen.controls.map((x, i) => `${i + 1} ${x.kind} "${safe(x.name)}" ${Math.round(x.x * k)},${Math.round(x.y * k)}`).join('\n')
  return { image: r.image, note: `${note ? `${note}\n` : ''}Screen ${r.width}x${r.height}. In front: ${safe(front.app)}${front.title ? ` (${safe(front.title)})` : ''}.${list ? `\nControls in this window (number, kind, name, position):\n${list}` : ''}` }
}
/** The screen that goes along with a new task. */
export const first = () => view(begin())
export async function look(i: any, gone?: AbortSignal): Promise<Shot> {
  const c = begin(gone)
  if (!i?.area) { const r = await view(c); return { said: said(), ...r } }
  hold(c)
  const [x, y, x2, y2] = (Array.isArray(i.area) ? i.area : []).map(Number), a = spot(c, x, y), b = spot(c, x2, y2)
  if (b.x - a.x < 8 || b.y - a.y < 8) throw new UserError('An area is [left, top, right, bottom] in the latest screenshot.')
  const r = await panel.call('look', { area: [a.x, a.y, b.x, b.y] })
  hold(c)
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
function place(c: Call, i: any): Point {
  if (i.control == null) return spot(c, i.x, i.y)
  const x = c.seen.controls[Number(i.control) - 1]
  if (!x) throw new UserError(`There is no control ${i.control} in the latest look.`)
  return { x: x.x, y: x.y }
}

// ---------- acting ----------
/** What the user says or types during a review is the answer to it. */
export let reviewing = false
async function confirm(c: Call, text: string) {
  hold(c)
  reviewing = true
  let ok = false
  try { ok = (await panel.call('review', { text: oneLine(text, 200), seconds: REVIEW }, REVIEW * 1000 + 30_000)).ok } finally { reviewing = false }
  hold(c)
  if (news()) throw new UserError('The user said something new, so this step was not done.')
  if (!ok) throw new UserError('The user cancelled this step. Do not retry it. Ask what they want instead.')
}
/** Does one step. Returns how long the screen usually needs afterwards: at least, at most. */
async function step(c: Call, i: any): Promise<[number, number]> {
  const kind = String(i.do), review = i.review ? String(i.review) : ''
  /** `risk` says what to ask the user before it happens. A drag acts on every app it crosses, so all its points are checked. */
  const act = async (op: string, args: object, points: (Point | null)[], what: string, risk: (t: Target) => string = () => '') => {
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
  }
  switch (kind) {
    case 'open': {
      const url = i.url ? String(i.url) : ''
      if (url && (!/^https?:\/\/[^\s]+$/i.test(url) || !URL.canParse(url))) throw new UserError('Only http and https addresses can be opened.')
      const t = i.app ? await panel.call<Target>('find', { app: String(i.app).trim().slice(0, 80) }) : url ? await panel.call<Target>('browser') : null
      if (!t) throw new UserError('Give an app or a web address to open.')
      hold(c)
      await allowed(c, { ...t, title: '' }, url ? `open ${url}` : `open ${t.app}`)
      if (review) await confirm(c, review)
      hold(c)
      await panel.call('launch', { bundle: t.bundle, url: url || undefined })
      return url ? [0.7, 3] : [0.35, 1.8]
    }
    case 'click': {
      const right = i.button === 'right'
      await act('click', { button: right ? 'right' : 'left', count: Number(i.count) || 1, hold: i.hold ? modifiers(String(i.hold)) : '' }, [place(c, i)], right ? 'right-click' : 'click', t => (risky(t) ? `Press "${t.label}" in ${t.app}?` : ''))
      return [0.12, 0.9]
    }
    case 'hover': await act('hover', {}, [place(c, i)], 'point at something'); return [0.35, 0.8]
    case 'drag': {
      if (i.path != null) {
        const list = Array.isArray(i.path) ? i.path : []
        if (list.length < 2 || list.length > 200) throw new UserError('A path has 2 to 200 points, each [x, y].')
        const path = list.map((p: any) => spot(c, p?.[0], p?.[1])), some = path.filter((_: Point, n: number) => n === 0 || n === path.length - 1 || n % Math.ceil(path.length / 6) === 0)
        await act('drag', { path: path.map((p: Point) => [p.x, p.y]) }, some, 'draw')
        return [0.05, 0.3]
      }
      const to = spot(c, i.to_x, i.to_y)
      await act('drag', { x2: to.x, y2: to.y }, [place(c, i), to], 'drag')
      return [0.15, 0.9]
    }
    case 'scroll': {
      const n = Math.min(60, Math.max(1, Number(i.amount) || 8)), d = String(i.direction ?? 'down')
      await act('scroll', { dy: d === 'up' ? n : d === 'down' ? -n : 0, dx: d === 'left' ? n : d === 'right' ? -n : 0 }, [place(c, i)], `scroll ${d}`)
      return [0.1, 0.6]
    }
    case 'type': {
      const text = String(i.text ?? '')
      if (!text || text.length > 5000) throw new UserError('Type between 1 and 5000 characters at a time.')
      await act('type', { text }, [null], `type "${oneLine(text, 200)}"`, t => (!/[\n\r]/.test(text) ? '' : TERMINALS.test(t.bundle) ? `Run "${oneLine(text, 120)}" in ${t.app}?` : isChat(t) ? `Send this in ${t.app}?` : ''))
      return [0.06, 0.5]
    }
    case 'key': {
      const k = keys(String(i.key ?? ''))
      // Pressing the panel's own shortcut would hide it.
      if (leaves(k) || k === keys(settings.shortcut)) throw new UserError('That shortcut leaves the current app. Use "open" to change apps.')
      await act('key', { key: k, seconds: Math.min(5, Math.max(0, Number(i.seconds) || 0)) }, [null], `press ${k}`, t => doubt(k, t))
      return [0.12, 0.9]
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
let doing: { c: Call; end: Promise<Shot> } | null = null
/** Does several steps without going back to the model in between, then looks once. This is where most of the speed comes from. */
export async function act(i: any, gone?: AbortSignal): Promise<Shot> {
  const c = begin(gone)
  hold(c)
  while (doing) {
    if (!over(doing.c)) throw new UserError('Another do is still running, so this one was not done. Put all steps into one call and wait for its result.')
    await doing.end.catch(() => {})
  }
  const mine = { c, end: steps(c, i) }
  doing = mine
  // Nobody is waiting for the result any more, so the step in progress must not go on either.
  gone?.addEventListener('abort', () => { if (doing === mine) pause() }, { once: true })
  try { return await mine.end } finally { if (doing === mine) doing = null }
}
async function steps(c: Call, i: any): Promise<Shot> {
  const list: any[] = Array.isArray(i.steps) ? i.steps : []
  if (!list.length || list.length > 20) throw new UserError('Give 1 to 20 steps.')
  let done = 0, wait: [number, number] = [0, 0.05], why = ''
  try {
    for (const x of list) {
      // First, so that whatever the user does while the screen settles is noticed below. Strokes of one drawing follow each other quickly.
      if (done) await panel.call('settle', x?.path && list[done - 1]?.path ? { least: 0.02, most: 0.05 } : { least: wait[0], most: wait[1] })
      hold(c)
      if (news()) { why = 'The user said something new, so the remaining steps were not done.'; break }
      if (done && Date.now() >= c.until) { why = 'This took long, so the remaining steps were not done yet. Go on with them if they are still right.'; break }
      if (x?.do === 'wait' && c.waited >= WAIT) { why = `You have waited ${WAIT / 1000} seconds, so the remaining steps were not done. Look at what is on the screen now and go on from there.`; break }
      if (x?.do !== 'wait' && (await panel.call('yours', {}, 40_000)).used) { why = 'The user used the mouse or keyboard meanwhile, so the screen may have changed. The remaining steps were not done. Look at this and go on from here.'; break }
      hold(c)
      wait = await step(c, x ?? {})
      done++
    }
  } catch (e) {
    if (over(c)) throw new UserError('The user stopped this.')
    // What the user said never goes into an error: the AI's own program may write those to a log.
    if (!done) { const s = said(); if (s) return { said: s, note: errText(e), image: null }; throw new UserError(errText(e)) }
    why = `Step ${done + 1} failed: ${errText(e)}`
  }
  const r = await view(c, `${done} of ${list.length} ${list.length === 1 ? 'step' : 'steps'} done.${why ? ` ${why}` : ''}`, wait[0], wait[1])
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
    const at = s.control != null ? place(c, s) : null
    if (at && s.kind !== 'arrow') return { kind: s.kind, x: at.x - 34, y: at.y - 20, x2: at.x + 34, y2: at.y + 20, text, color }
    const to = at ?? (s.x2 != null ? spot(c, s.x2, s.y2) : null), from = at ? { x: Math.max(0, at.x - 90), y: at.y + 70 } : spot(c, s.x, s.y)
    return { kind: s.kind, ...from, x2: (to ?? from).x, y2: (to ?? from).y, text, color }
  })
  await panel.call('draw', { shapes, clear: i.clear === true })
  hold(c)
  return { said: said(), note: shapes.length ? 'Drawn on the user\'s screen. It is not in your screenshots.' : 'Cleared.', image: null }
}
