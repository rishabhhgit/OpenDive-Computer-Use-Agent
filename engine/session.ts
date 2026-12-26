import * as accounts from './accounts.ts'
import { agent, aside, asks, busy, clear, direct, forget, init, interrupt, kill, listens, renew, respond, send, shutdown, warm, withdraw } from './agent.ts'
import * as computer from './computer.ts'
import * as ears from './ears.ts'
import { keys, SECRETS } from './limits.ts'
import * as panel from './panel.ts'
import { plan, refuses, type Plan } from './quick.ts'
import { save, settings, type Access } from './settings.ts'
import { EXPECTED, isCheer, isHalt, isMedia, isNo, isNoise, isStop, isThanks, isYes, NO, NOISE, OPEN, STOP, YES } from './speech.ts'
import * as times from './times.ts'
import { errText, oneLine, PC, WIN } from './util.ts'

/** What was asked for before access was given. Null while that question is not open. */
let held: string | null = null
/** What to do as soon as the system allows the screen, mouse and keyboard, and somebody is signed in. It is never written to a file. */
let later = ''
/** Counts stops. What was said before one must not start after it, however long it had to wait. */
let cut = 0
/** When the agent last finished something. */
let idleSince = 0
const show = (s: object) => panel.tell('state', s)
const complain = (e: unknown) => show({ notice: oneLine(errText(e), 240) })

const config = () => ({
  stop: STOP, no: NO, yes: YES, open: OPEN, noise: NOISE, secrets: SECRETS, expected: EXPECTED,
  agent: settings.agent, accounts: accounts.list(),
  ears: ears.state(), model: settings.model, speed: settings.speed, access: settings.access, shortcut: settings.shortcut, instructions: settings.instructions,
})
const refresh = () => panel.tell('config', config())

// ---------- settings ----------
export const SHORTCUTS = WIN ? ['ctrl+space', 'ctrl+alt+space', 'ctrl+shift+space', 'ctrl+shift+k'] : ['ctrl+space', 'ctrl+option+space', 'shift+cmd+space', 'shift+cmd+k']
function change(d: any) {
  if (accounts.isAgent(d.agent) && d.agent !== settings.agent) { save({ agent: d.agent }); clear(); void allowed().catch(complain) }
  if (d.model === 'fast' || d.model === 'smart') save({ model: d.model })
  if (d.speed === 'deliberate' || d.speed === 'balanced' || d.speed === 'fast') save({ speed: d.speed })
  if (typeof d.instructions === 'string') save({ instructions: d.instructions.slice(0, 4000) })
  if (typeof d.shortcut === 'string') { const k = keys(d.shortcut); if (SHORTCUTS.includes(k)) save({ shortcut: k }) }
  if (d.access === 'none' || d.access === 'screen' || d.access === 'full') setAccess(d.access)
  refresh()
  renew()
}
function setAccess(to: Access) {
  const less = to === 'none' || (to === 'screen' && settings.access === 'full')
  if (less) cut++
  save({ access: to })
  held = null
  if (less) {
    // Less access must take effect now, not after the current task.
    computer.forgetApps(); agent.queue.length = 0; later = ''
    if (busy()) kill()
  }
  if (to === 'none') { panel.tell('listen', { on: false, drop: true }); forget(); show({ reply: '', notice: '' }) }
  showQuestion()
}

// ---------- questions ----------
function askAccess(text = '') {
  held = [held, text].filter(Boolean).join('\n')
  panel.tell('ask', {
    ask: 'access', title: `Let it use your ${PC}?`,
    detail: `You are asked only once. It sees your screen and uses your mouse and keyboard. Pictures of the screen go to ${accounts.PROGRAMS[settings.agent].title}. Text on a page can try to trick it, so stay nearby.`,
    choices: [{ id: 'full', title: 'Complete access', detail: 'Does what you say, in any app, without asking' }, { id: 'screen', title: 'Limited access', detail: `Asks before ${WIN ? 'terminals, Windows settings' : 'Terminal, System Settings'} and code apps` }, { id: 'none', title: 'Not now', detail: '' }],
  })
}
function showQuestion() {
  if (agent.question) panel.tell('ask', { ask: 'app', ...agent.question })
  else if (held != null) askAccess()
  else panel.tell('ask', { ask: null })
}

// ---------- instructions ----------
/** Stops everything at once. Returns whether there was anything to stop. */
function stopAll(): boolean {
  cut++; heard = { words: '', at: 0 }
  computer.pause()
  // Neither may what waits for access or a permission start by itself afterwards.
  const waited = !!held || !!later, was = busy()
  if (held) held = ''
  later = ''
  agent.queue.length = 0
  void interrupt().catch(complain)
  return was || waited
}
function stopWord(text: string) {
  const recent = Date.now() - idleSince < 15_000
  if (stopAll()) return show({ notice: '' })
  // With nothing to stop for a while, "pause" or "band karo" is about music or a video.
  if (!recent && settings.access !== 'none' && isMedia(text)) return start(text)
  show({ notice: 'Nothing is running.' })
}
/** What was said last. A stop forgets it, because after that the same words are a new start. */
let heard = { words: '', at: 0 }
/** Something the user said or typed. `other`: the same words as a second listener has read them. */
async function instruct(text: string, spoken: boolean, other = ''): Promise<void> {
  text = text.trim().slice(0, 20_000)
  if (!text || (spoken && isNoise(text))) return
  spoke = spoken
  if (isStop(text)) return stopWord(text)
  // A whole sentence twice within seconds is the same request. A short one can be meant: "next", "scroll down".
  if (spoken) {
    const words = text.toLowerCase().replace(/[\p{P}\p{S}]+/gu, '').trim(), again = words === heard.words && words.split(/\s+/).length > 3 && Date.now() - heard.at < 6000
    heard = { words, at: Date.now() }
    if (again) return
  }
  if (settings.access === 'none') return askAccess(text)
  if (agent.question) {
    // Speech can refuse a request but never allow one: anyone nearby could say it.
    if (isCheer(text)) return spoken || !isYes(text) ? show({ notice: 'Press Allow. Saying it is not enough, because anyone nearby could.' }) : respond('allow')
    if (isNo(text)) return respond('deny')
    // Anything else is a change of plan, so the question is no longer needed.
    void send(text); return withdraw()
  }
  // "Good" or "thanks" after the work is done is not a new task.
  if (!busy() && spoken && isThanks(text) && !asks(says)) return show({ feel: 'loved' })
  if (isThanks(text)) show({ feel: 'loved' })
  await start(both(text, other), [text, other])
}
/** Words that change nothing about what is asked for. */
const SMALL = new Set('a an the to for of in on at and please ok okay so um uh is it its that this just can could you me my ka ki ke ko mein par pe se hai aur na zara'.split(' '))
/** Two listeners seldom mishear the same word, so the model gets both readings where they differ in a word that counts. Otherwise two readings only look like two requests. */
export function both(text: string, other: string) {
  const words = (t: string) => t.toLowerCase().split(/[\s\p{P}\p{S}]+/u).filter(Boolean), all = (t: string) => words(t).join(''), main = (t: string) => words(t).filter(w => !SMALL.has(w)).join('')
  return !main(other) || all(other) === all(text) || main(other) === main(text) ? text : `${text}\n(ONE request, said once. A second listener heard this same sentence as: ${other.trim().slice(0, 20_000)})`
}
/** What is so simple that it needs no AI. With two readings of the same words it has to be clear: neither may say more than that, or the opposite. */
async function simple(readings: string[]): Promise<Plan | null> {
  const count = (t: string) => t.split(/\s+/).filter(Boolean).length, all = readings.filter(t => t.trim()), plans = await Promise.all(all.map(plan)), good = plans.filter(p => !!p), n = plans.findIndex(p => !!p)
  return good.length && new Set(good.map(p => JSON.stringify(p))).size === 1 && all.every((t, i) => plans[i] || count(t) <= count(all[n]) && !refuses(t)) ? good[0] : null
}
/** You may be done speaking, but the pause is still short. So it looks at the screen already, and what is simple does not wait for the rest of the pause. */
async function maybe(readings: string[]) {
  if (busy() && moves || agent.question || held != null || settings.access === 'none') return
  if (!busy()) computer.glance()
  const mine = cut
  if (await simple(readings) && mine === cut && !(busy() && moves)) panel.tell('take', { text: readings[0] })
}
/** A simple command while the AI has something to do. As long as it only thinks or looks, perhaps because of words that were not meant for it at all, nobody waits for that. In the middle of its steps only the volume can be changed without getting in its way. */
async function beside(said: string[]): Promise<boolean> {
  // Another simple command is going on. This one comes right after it.
  if (agent.status !== 'running' || agent.alone) return false
  const { run } = agent, now = await simple(said)
  if (!now || run !== agent.run || moves && !now.volume) return false
  return computer.quickly(now, said[0]).then(() => { aside(said[0]); unmeant = 0; return true }, () => false)
}
/** `said`: the words alone, as each listener has read them. */
async function start(text: string, said: string[] = [text]) {
  const mine = cut
  // While it works, new words go straight to it.
  if (busy()) {
    if (isHalt(text)) computer.pause()
    if (await beside(said) || mine !== cut) return
    if (busy()) return send(text)
  }
  const p = await panel.call('status')
  if (mine !== cut) return
  // Without eyes and hands the agent could only make excuses, so the task waits until they are allowed and then starts by itself.
  if (!p.screen || !p.control) return wait(text, 'I start as soon as you have allowed this.')
  const now = await simple(said)
  if (mine !== cut) return
  if (now && !busy()) {
    show({ reply: '', notice: '' }); unmeant = 0
    // Shortly after a question of the AI, a name can also be the answer to it. So it is told, but nobody waits for that.
    const answer = !!now.named && asks(says) && Date.now() - idleSince < 60_000, more = await direct(said[0], () => computer.quickly(now))
    if (more && answer && mine === cut) more.unshift(`${text}\n(This was done at once, without you. If it is also the answer to your question, go on with that. Otherwise there is nothing left to do.)`)
    // What you said meanwhile can be just as simple.
    if (more) { for (const t of more) await start(t, t === more[0] && answer ? [] : [t]); return }
    if (mine !== cut) return
  }
  if (accounts.blocked(settings.agent)) {
    // You may have signed in somewhere else.
    await accounts.check(settings.agent)
    if (mine !== cut) return
    if (accounts.blocked(settings.agent)) return wait(text, 'I start as soon as you are signed in.')
  }
  if (!busy()) show({ reply: '', notice: '' })
  await send(text)
}
function wait(text: string, notice: string) { later = [later, text].filter(Boolean).join('\n'); show({ reply: '', notice }) }
/** Starts what had to wait, if nothing is missing any more. */
async function allowed(p?: { screen: boolean; control: boolean }) {
  if (!later || accounts.blocked(settings.agent)) return
  p ??= await panel.call('status')
  if (!p!.screen || !p!.control || !later) return
  const text = later
  later = ''
  await instruct(text, false)
}

// ---------- accounts ----------
/** Whoever signs in wants to use that account. */
function signedIn(id: accounts.AgentId) {
  if (settings.agent !== id && busy()) kill()
  save({ agent: id }); clear(); show({ notice: '' }); refresh(); showQuestion(); warm()
  void allowed().catch(complain)
}
async function account(what: string, id: unknown, way = '') {
  if (what === 'check') return void await accounts.checkAll()
  if (!accounts.isAgent(id)) return
  if (what === 'signin') return accounts.signIn(id, way)
  if (what === 'install') return accounts.install(id)
  if (what === 'cancel') return accounts.cancel(id)
  if (what === 'signout') {
    if (id === settings.agent) { if (busy()) kill(); shutdown() }
    return accounts.signOut(id)
  }
}
/** At the very first start: whichever account is already there. Later it stays with what you chose, because that is whom you let see your screen. */
function choose() {
  if (settings.access !== 'none' || !accounts.blocked(settings.agent)) return
  const id = accounts.IDS.find(i => accounts.state(i) === 'in')
  if (id) { save({ agent: id }); refresh(); showQuestion() }
}

// ---------- what happens in the panel ----------
async function event(name: string, d: any): Promise<void> {
  if (name === 'hello') {
    computer.stopped(Number(d.stops) || 0)
    const p = await panel.call('config', config())
    showQuestion()
    if (settings.access === 'none') askAccess(); else warm()
    void accounts.checkAll().then(choose)
    return allowed(p)
  }
  if ((name === 'typed' || name === 'said') && !busy()) times.begin(Number(d.after))
  if (name === 'typed') return instruct(String(d.text), false)
  if (name === 'said') return instruct(String(d.text), true, String(d.other ?? ''))
  if (name === 'maybe') return maybe([String(d.text), String(d.other ?? '')])
  if (name === 'stop') {
    computer.stopped(Number(d.n) || 0)
    if (d.text) stopWord(String(d.text)); else { stopAll(); show({ notice: '' }) }
    return
  }
  if (name === 'answer') {
    if (d.ask !== 'access') return respond(String(d.choice))
    const text = held
    held = null
    if (d.choice === 'none') return showQuestion()
    change({ access: d.choice })
    if (text) return instruct(text, false)
    return warm()
  }
  if (name === 'mic') return listens(d.on === true && settings.access !== 'none')
  if (name === 'opened') { if (accounts.blocked(settings.agent)) void accounts.check(settings.agent).then(() => allowed()).catch(complain); if (settings.access === 'none') askAccess(); else warm() }
  if (name === 'account') return account(String(d.do), d.id, String(d.way ?? ''))
  if (name === 'permissions') return allowed(d)
  if (name === 'prefs') return change(d)
  if (name === 'forget') { if (busy()) kill(); agent.queue.length = 0; forget(); show({ reply: '', notice: '' }); warm() }
}

export function run(mcp: { url: string; file: string }) {
  init({
    changed() {
      if (!busy()) { idleSince = Date.now(); acts = moves = false }
      show({ status: agent.status, ...(busy() ? {} : { doing: '', job: '' }), ...(agent.status === 'error' ? { notice: agent.error } : {}) })
      // Otherwise nobody knows why it thinks all the time and does nothing.
      if (!busy() && unmeant === 4) { unmeant++; show({ notice: 'I hear talk that does not seem to be for me.' }) }
      showQuestion()
    },
    // What a step is called comes from the step itself, see engine/computer.ts.
    doing(tool, input) {
      clearTimeout(push); push = undefined; acts ||= !!tool; moves ||= !!tool && tool !== 'look'
      show({ reply: '', ...(input?.description ? { doing: oneLine(String(input.description), 90) } : {}), ...(!tool && input?.job ? { job: input.job } : {}) })
    },
    ahead(key, steps) { acts = moves = true; computer.ahead(key, steps) },
    says(text, done) {
      says = text
      // It heard something and found nothing to do.
      if (done) unmeant = spoke && !acts && SILENT.test(text) ? unmeant + 1 : 0
      if (done) { clearTimeout(push); push = undefined; return show({ reply: SILENT.test(text) ? '' : text.slice(-4000) }) }
      // An answer to a question is shown while it is written. What it writes between steps is nobody's business.
      if (!acts && text.length > 80) push ??= setTimeout(() => { push = undefined; show({ reply: says.slice(-4000) }) }, 80)
    },
    see: computer.first,
    stopping: computer.stopTask,
    done: computer.taskDone,
    signedOut(text) { if (text) wait(text, 'I start as soon as you are signed in.') },
  }, mcp)
  accounts.init({ changed: () => panel.tell('accounts', { accounts: accounts.list() }), signedIn })
  return (name: string, d: any) => void event(name, d).catch(complain)
}
/** "-", however it is written. */
const SILENT = /^[\s\-–—.]*$/
/** `acts`: it has used the computer for this task. `moves`: and not only looked at it. */
let says = '', acts = false, moves = false, push: NodeJS.Timeout | undefined
/** Whether the last words were spoken, and how often in a row they were not meant for it. */
let spoke = false, unmeant = 0
