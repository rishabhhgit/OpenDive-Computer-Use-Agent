import { blocked, expired, PROGRAMS } from './accounts.ts'
import { startClaude } from './backends/claude.ts'
import { startCodex } from './backends/codex.ts'
import { startGemini } from './backends/gemini.ts'
import type { Backend, Result } from './backends/types.ts'
import { NOTHING, rules } from './rules.ts'
import { settings } from './settings.ts'
import { isThanks } from './speech.ts'
import * as times from './times.ts'
import { clip, errText, UserError } from './util.ts'

/** What to use for "fast" and "smart". The names always mean the newest model of that kind. */
const MODELS = {
  claude: { fast: { model: 'sonnet', effort: 'low' }, smart: { model: 'opus', effort: 'medium' } },
  codex: { fast: { model: '', effort: 'low' }, smart: { model: '', effort: 'medium' } },
  gemini: { fast: { model: 'gemini-4-hydrogen-low', effort: '' }, smart: { model: 'gemini-4-hydrogen-high', effort: '' } },
}
const START = { claude: startClaude, codex: startCodex, gemini: startGemini }

/** Old screenshots only make it slow and expensive. Beyond this many tokens it goes on in a new conversation, with a short summary of this one. */
const FULL = 90_000
/** After this long without work its process ends. The next task starts a new one. */
const IDLE = Number(process.env.OPENDIVE_IDLE_SECONDS ?? 900) * 1000

export type Status = 'idle' | 'running' | 'waiting' | 'error'
export interface Question { title: string; detail: string; choices: { id: string; title: string; detail?: string }[] }

/** The agent as others see it. `run` changes whenever work starts or ends, so nothing left over from one task can act in the next. */
export const agent = { status: 'idle' as Status, error: '', run: 0, queue: [] as string[], question: null as Question | null, /** What is going on is a simple command, without the model. */ alone: false }
export const busy = () => agent.status === 'running' || agent.status === 'waiting'

interface Hooks {
  /** Status, question or error changed. */
  changed(): void
  doing(tool: string, input: any): void
  /** Steps that are complete while the model still writes the rest of its call. */
  ahead(key: string, steps: unknown[]): void
  /** The answer so far, or all of it. */
  says(text: string, done: boolean): void
  /** The screen that goes to the model together with a task, so its first step is to act instead of to look. */
  see(): Promise<{ note: string; image: string } | null>
  /** Runs before work is interrupted, whichever way that was asked for. */
  stopping(): void
  done(): void
  /** Nobody is signed in any more, so this could not be done. */
  signedOut(text: string): void
}
let hooks: Hooks
let mcpConfig = { url: '', file: '' }
export function init(h: Hooks, mcp: typeof mcpConfig) { hooks = h; mcpConfig = mcp }

let backend: Backend | null = null
/** Changes with every new process, so late news from an old one is ignored. */
let epoch = 0
/** What the running process was started with. */
let made = ''
/** Whether it knows the conversation so far. */
let informed = true
let used = 0
/** Between accepting a task and handing it over. An interrupt then cancels it. */
let starting: 'no' | 'yes' | 'cancelled' = 'no'
let idle: NodeJS.Timeout | undefined
/** The conversation in words, only in memory. */
let talk: { who: 'User' | 'You'; text: string }[] = []
let reply = { key: '', text: '' }
/** The company could not be reached, and that is what the panel shows. */
let trouble = false
/** What was done without the model since it last heard something. */
let did: string[] = []

const recipe = () => JSON.stringify([settings.agent, settings.model, rules()])
function set(status: Status, error = '') { agent.status = status; agent.error = error; hooks.changed() }

function drop() { epoch++; backend?.stop(); backend = null }
function ensure(): Backend {
  if (backend && made === recipe()) return backend
  drop()
  const mine = epoch, on = <T extends unknown[]>(f: (...a: T) => void) => (...a: T) => { if (mine === epoch) f(...a) }
  const back = () => { times.wakes(); if (trouble) { trouble = false; hooks.doing('', { description: 'Thinking…', job: 'think' }) } }
  made = recipe(); informed = !talk.length; used = 0; did = []
  backend = START[settings.agent]({
    doing: on((tool, input) => { times.wakes(); trouble = false; hooks.doing(tool, input) }),
    ahead: on((key, steps) => { back(); if (agent.status === 'running') hooks.ahead(key, steps) }),
    text: on((key, text) => { back(); reply = { key, text }; hooks.says(text, false) }),
    delta: on((key, text) => { back(); reply = { key, text: (reply.key === key ? reply.text : '') + text }; hooks.says(reply.text, false) }),
    used: on(n => { back(); used = n }),
    retrying: on(offline => { trouble = true; hooks.doing('', { description: offline ? 'No connection. Trying again…' : `${PROGRAMS[settings.agent].title} is busy. Trying again…`, job: offline ? 'offline' : 'wait' }) }),
    end: on(finish),
    exit: on(reason => { backend = null; if (busy()) finish({ ok: false, text: '', error: reason }) }),
  }, { ...MODELS[settings.agent][settings.model], rules: rules(), mcp: mcpConfig })
  return backend
}
/** The microphone is on, so a task can come at any moment. */
let listening = false
function rest() {
  clearTimeout(idle)
  idle = setTimeout(() => { if (!busy() && !listening) drop() }, IDLE)
  idle.unref()
}
/** Gemini's program takes five seconds to start. So it is there as long as somebody listens, and rests like the others afterwards. */
export function listens(on: boolean) { listening = on; if (on) warm(); else if (backend && !busy()) rest() }
/** Starts its process before there is anything to do, so the first task does not wait for it. */
export function warm() {
  // After an error a new process waits for the next task. By then you may have signed in, which a running one does not notice.
  if (busy() || agent.status === 'error' || blocked(settings.agent)) return
  try { ensure(); rest() } catch { /* the first task will say what is wrong */ }
}

const recap = () => {
  let left = 6000
  const lines = talk.slice(-24).reverse().map(t => `${t.who}: ${clip(t.text, 500)}`).filter(l => (left -= l.length) > 0).reverse()
  return `<earlier_conversation>\n${lines.join('\n')}\n</earlier_conversation>\n\n`
}
/** Gives the agent something to do, or tells it something new while it works. */
export async function send(text: string): Promise<void> {
  if (busy()) { agent.queue.push(text); return }
  // What an error or a stop left behind goes first. Later on it would look like something new.
  await begin([...agent.queue.splice(0), text].join('\n'))
}
/** Something simple was done while the model was thinking about something else. */
export function aside(text: string) { talk.push({ who: 'User', text }); did.push(text) }
/** Does something simple without the model. Returns what you said meanwhile, or null if it did not work. Then the model gets it, as if nothing had happened. */
export async function direct(text: string, act: () => Promise<void>): Promise<string[] | null> {
  clearTimeout(idle)
  agent.run++; reply = { key: '', text: '' }; starting = 'yes'; trouble = false
  agent.alone = true; set('running'); times.now('did')
  const { run } = agent
  let done = true
  try { await act() } catch { done = false } finally { agent.alone = false }
  if (run !== agent.run) return []
  const cancelled = (starting as string) === 'cancelled'
  starting = 'no'
  if (cancelled) { talk.push({ who: 'User', text }); finish({ ok: false, text: '', interrupted: true }); return [] }
  if (!done) { agent.run++; agent.status = 'idle'; return null }
  const more = agent.queue.splice(0)
  talk.push({ who: 'User', text }); did.push(text); times.end('at once')
  finish({ ok: true, text: NOTHING })
  return more
}
async function begin(text: string): Promise<void> {
  let to: Backend
  try { to = ensure() } catch (e) { set('error', errText(e)); throw e }
  clearTimeout(idle)
  const past = informed || !talk.length ? '' : recap(), mine = epoch, since = !past && did.length ? `(Since your last answer this was already done for the user: ${did.map(t => `"${clip(t, 80)}"`).join(', ')}.)\n\n` : ''
  did = []
  talk.push({ who: 'User', text })
  if (talk.length > 60) talk = talk.slice(-40)
  agent.run++; reply = { key: '', text: '' }; starting = 'yes'; trouble = false
  set('running'); times.now('looked')
  const view = await hooks.see().catch(() => null), cancelled = (starting as string) === 'cancelled'
  starting = 'no'
  if (mine !== epoch) return
  if (cancelled) return finish({ ok: false, text: '', interrupted: true })
  informed = true; times.now('thought')
  to.send(`${past}${since}${text}${view ? `\n\n<screen_now>\n${view.note}\n</screen_now>` : ''}`, view?.image).catch(e => { if (mine === epoch) finish({ ok: false, text: '', error: errText(e) }) })
}
function finish(r: Result) {
  if (!busy()) return
  agent.run++; starting = 'no'; times.end(r.ok ? `${settings.agent} ${settings.model}` : r.interrupted ? 'stopped' : 'failed')
  withdraw()
  if (r.interrupted) talk.push({ who: 'You', text: '(stopped by the user before it was finished)' })
  else if (r.text) talk.push({ who: 'You', text: r.text })
  const failed = !r.ok && !r.interrupted
  if (r.ok) hooks.says(r.text, true)
  hooks.done()
  if (failed && SIGNED_OUT.test(r.error ?? '')) {
    // The same words go to it again after signing in.
    const text = talk.at(-1)?.who === 'User' ? talk.pop()!.text : ''
    drop(); expired(settings.agent)
    set('error', `${PROGRAMS[settings.agent].title} is not signed in.`)
    return hooks.signedOut([text, ...agent.queue.splice(0)].filter(Boolean).join('\n'))
  }
  set(failed ? 'error' : 'idle', failed ? explain(r.error || 'Something went wrong. Try again.') : '')
  // An error usually repeats, so what was said meanwhile waits for the next message, and that gets a new process.
  if (failed) return drop()
  // Applause for the answer that was just being written is not a new task, but it can be the answer to a question.
  if (r.ok && !asks(r.text) && agent.queue.every(isThanks)) agent.queue.length = 0
  if (agent.queue.length) return void begin(agent.queue.splice(0).join('\n')).catch(() => {})
  if (used > FULL) drop()
  warm()
}
const SIGNED_OUT = /not (logged|signed) in|log ?in\b|sign ?in again|unauthorized|authenticat|invalid api key|\b401\b/i
/** Whether it ended with a question, so that even a plain "yes" is an answer. */
export const asks = (text: string) => /[?？]/.test(text.slice(-400))
/** Says what to do about the problems people really run into. */
function explain(error: string): string {
  const name = PROGRAMS[settings.agent].title
  if (/usage limit|rate.?limit|429|quota|resource.?exhausted|out of credits|credit balance/i.test(error)) return `${name} has reached its limit: ${clip(error, 160)}`
  if (/ENOTFOUND|ECONN|network|fetch failed|offline/i.test(error)) return 'There is no connection to the AI. Check your internet connection.'
  return clip(error, 240)
}

/** Ends the work in progress. */
export async function interrupt(): Promise<void> {
  if (!busy()) return
  hooks.stopping()
  if (starting !== 'no') { starting = 'cancelled'; return }
  withdraw()
  const { run } = agent
  // If it never confirms, its process ends, so it does not stay stuck.
  setTimeout(() => { if (busy() && agent.run === run) { drop(); finish({ ok: false, text: '', interrupted: true }) } }, 6000).unref()
  await backend?.interrupt()
}
/** Ends it at once, together with its process. */
export function kill() { if (busy()) hooks.stopping(); drop(); finish({ ok: false, text: '', interrupted: true }) }
/** An old error is no longer true, for example after signing in. */
export function clear() { if (agent.status === 'error') set('idle') }
export function shutdown() { epoch++; backend?.stop(); backend = null }
/** Starts over: it forgets the conversation. */
export function forget() { talk = []; drop() }
/** Uses changed settings from now on. A busy agent keeps the old ones until its next task. */
export const renew = () => { if (!busy() && backend && made !== recipe()) warm() }

/** Hands over what the user said while it worked. */
export function takeQueued(): string[] {
  const all = agent.queue.splice(0)
  for (const text of all) talk.push({ who: 'User', text })
  return all
}

let answer: ((choice: string) => void) | null = null
/** Asks the user something on the agent's behalf. Resolves with the id of the choice, or '' if the question was withdrawn. */
export function ask(q: Question): Promise<string> {
  if (!busy()) throw new UserError('The user stopped this.')
  withdraw()
  agent.question = q
  set('waiting')
  return new Promise(ok => { answer = ok })
}
export function respond(choice: string) {
  if (!answer) return
  const f = answer
  answer = null; agent.question = null
  if (agent.status === 'waiting') set('running')
  f(choice)
}
export const withdraw = () => respond('')
