import { card, fresh, missing, PERSONAL, phase, question, working, type Account, type Board, type Page, type Personal, type Shape } from '../ui/board.ts'
import type { FromApp } from '../ui/bridge.ts'
import { SPECIES, EXTRAS } from '../ui/pets.ts'
import { echoes, plain } from '../ui/words.ts'
import { Failure } from './link.ts'

type Json = Record<string, any>
const uptime = () => performance.now() / 1000, sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
/** `other`: how a second listener has read the same words. */
export type Heard = { state: string } | { level: number } | { hearing: boolean } | { final: string; other?: string } | { failed: string }

/** Everything outside of this logic: the windows, the hands, the engine and the ears. The tests have their own. */
export interface World {
  /** To the engine. */
  engine(m: Json): void
  begin(): void
  hands: { call(op: string, args?: Json, ms?: number): Promise<any>; send(m: Json): void }
  /** To all pages. */
  pages(m: FromApp): void
  /** The logo is there. `through`: every click goes to the app behind, whatever is drawn there. */
  bar: { show(on: boolean): void; keys(on: boolean): void; focused(): boolean; through(on: boolean): void; hidden(on: boolean): void; home(): void; spot(at: [number, number]): void }
  desk: { visible(): boolean; using(): boolean; show(): boolean; away(): void; close(): void; small(): void; carry(way: 'start' | [number, number]): void }
  ears: { start(): void; stop(): void; forget(): void; unsent(): string; talking(): boolean; listenFor(words: { stop: string; no: string; open: string }): void; review(on: boolean): void; load(): void; names(names: string[]): void; twice(on: boolean): void }
  /** Reads a text aloud, or is quiet. */
  voice(text: string): void
  /** Points on the page for a point on the screen, as the hands count. */
  page(x: number, y: number): { x: number; y: number }
  mic(): boolean
  open(what: 'mic' | 'link' | 'update', url?: string): void
  /** Which version is the newest one. */
  newest(): Promise<Board['update']>
  copy(text: string): void
  shortcut(keys: string): boolean
  tray(working: boolean): void
  menu(which: string): void
  save(prefs: Prefs): void
  quit(): void
}
/** What the app remembers by itself. */
export interface Prefs { me: Personal; talks: boolean; aloud: boolean; twice: boolean; setup: boolean; spot: [number, number] | null; screen: number | null; window: [number, number, number, number] | null }
const text = (v: unknown, n = 24) => (typeof v === 'string' ? v.slice(0, n) : '')
/** Anything missing or unknown is replaced, so an old or damaged setting never does harm. */
export function personal(o: any): Personal {
  const d = o ?? {}, pet = text(d.pet)
  return {
    who: text(d.who), name: text(d.name), theme: ['cream', 'snow', 'lagoon', 'violet', 'rose', 'coral', 'graphite'].includes(d.theme) ? d.theme : 'cream', glass: d.glass === 'dark' ? 'dark' : 'white',
    pet: d.pet === undefined ? PERSONAL.pet : SPECIES.some(s => s[0] === pet) ? pet : '', coat: Math.max(0, Math.min(3, Math.floor(Number(d.coat)) || 0)), extra: EXTRAS.some(e => e[0] === d.extra) ? d.extra : 'none', swims: d.swims !== false,
  }
}
export function prefs(o: any): Prefs {
  const d = o ?? {}, list = (v: unknown, n: number) => (Array.isArray(v) && v.length === n && v.every(x => Number.isFinite(x)) ? v : null)
  return { me: personal(d.me), talks: d.talks === true, aloud: d.aloud !== false, twice: d.twice !== false, setup: d.setup === true, spot: list(d.spot, 2) as Prefs['spot'], screen: Number.isFinite(d.screen) ? d.screen : null, window: list(d.window, 4) as Prefs['window'] }
}

/** What the agent needs the screen for. Before any of it the window gets out of the way. */
const ON_SCREEN = new Set(['look', 'settle', 'target', 'find', 'click', 'hover', 'drag', 'scroll', 'type', 'key', 'launch', 'browser', 'draw'])
const MOUSE = new Set(['click', 'hover', 'drag', 'scroll'])

/** What the app does: it shows what is going on, listens, passes on what you say, and does on the screen what the engine asks for. The same as native/App.swift on the Mac. */
export class Panel {
  b: Board
  private w: World; private p: Prefs
  /** Counts how often you stopped it, so a late "go on" from before that is ignored. */
  private stops = 0; private halted = true
  private userAt = 0; private touchedAt = 0; private keyAt = -100; private askedAt = 0; private doneAt = 0; private noticeAt = 0; private stirred = uptime(); private lastEsc = -10
  private words: Record<string, RegExp> = {}; private shapes = 0
  private reviewing: ((ok: boolean) => void) | null = null; private run = 0; private got: NodeJS.Timeout | undefined
  /** You called the task off, it did something on the screen, and you had spoken: this decides how it ends. */
  private calledOff = false; private acted = false; private spoke = false
  private draft = false; private greeted = false; private clock: NodeJS.Timeout

  constructor(w: World, p: Prefs, version = '1.0.0') {
    this.w = w; this.p = p
    this.b = { ...fresh(), me: p.me, aloud: p.aloud, moved: !!p.spot, micAllowed: w.mic(), version }
    this.clock = setInterval(() => this.second(), 1000)
  }
  close() { clearInterval(this.clock); clearTimeout(this.got) }
  /** At the start. Whatever is missing is on one page of the window. Otherwise only the logo comes out. */
  start() {
    this.w.pages({ board: this.b }); this.begin()
    if (this.p.setup) { this.greeted = true; this.window('setup') } else this.show()
  }
  private set(change: Partial<Board>) {
    const was = this.b, wasWorking = working(was)
    let some = false
    for (const k in change) if (was[k as keyof Board] !== change[k as keyof Board]) some = true
    if (!some) return
    this.b = { ...was, ...change }
    if (!!this.b.review !== !!was.review) this.w.ears.review(!!this.b.review)
    this.w.pages({ board: change })
    if (working(this.b) !== wasWorking) { this.w.tray(working(this.b)); this.w.bar.hidden(working(this.b)) }
  }
  private keep(change: Partial<Prefs>) { this.p = { ...this.p, ...change }; this.w.save(this.p) }
  /** Where you have put the window, and on which screen the logo is. */
  remember(window: Prefs['window'], on = this.p.screen) { this.keep({ window, screen: on, ...(on !== this.p.screen ? { spot: null } : {}) }) }
  /** The hands have been started, or started again. They know nothing yet. */
  handsReady() { const { hands } = this.w; if (this.secrets) hands.send({ op: 'secrets', secrets: this.secrets }); hands.send({ op: 'speed', speed: this.b.speed }); if (!this.halted) hands.send({ op: 'resume' }) }
  private secrets = ''; private reading = ''
  private say(notice: string) { this.noticeAt = uptime(); this.set({ notice }) }
  private stir() { this.stirred = uptime(); if (this.b.asleep) this.set({ asleep: false }) }

  // ---------- shown and hidden ----------
  show() { if (this.b.up) return this.w.bar.show(true); this.w.bar.show(true); this.set({ up: true }); this.w.pages({ play: 'rise' }) }
  hide() {
    if (!this.b.up) return
    // From now on it is only something to look at: the keyboard goes back at once, and clicks go through.
    this.w.bar.keys(false); this.set({ up: false, writing: false }); setTimeout(() => { if (!this.b.up) this.w.bar.show(false) }, 200)
  }
  toggle() { if (this.b.up) this.pressed('hide'); else this.open() }
  private focusText() { this.show(); this.askedAt = uptime(); this.set({ writing: true }); this.w.bar.keys(true); this.w.pages({ play: 'focus' }) }
  private giveKeys() { if (this.w.bar.focused()) this.w.bar.keys(false) }
  /** The text field got the keyboard, or lost it. An empty field folds up again. */
  keys(on: boolean) { this.w.hands.send({ op: 'writing', on }); if (!on && this.b.writing && !this.draft) this.set({ writing: false }) }
  /** You are writing to the agent. Text left standing in the field does not hold it up for long. */
  private get drafting() { return this.w.bar.focused() && this.b.writing && uptime() - (this.draft ? Math.max(this.keyAt, this.askedAt) : this.askedAt) < 8 }
  /** Nothing is missing, so it can be told what to do. */
  private get able() { return this.b.connected && !missing(this.b).length && !this.b.ask }
  /** Shows the logo, ready for you to talk or type, whichever you did last. */
  private open() {
    this.stir(); this.show()
    if (this.b.stuck) return this.begin()
    this.event('opened')
    if (this.b.connected && missing(this.b).length) return this.window('setup')
    if (!this.able) return
    if (this.p.talks) this.listen(true); else if (!this.b.mic) this.focusText()
  }
  /** The window, as you left it. As long as something is missing, on the page that tells what. */
  window(tab?: Page | '') {
    const page = tab || (this.b.connected && missing(this.b).length ? 'setup' : this.b.page === 'setup' ? 'home' : this.b.page), hidden = !this.w.desk.visible()
    this.set({ page, deskSeen: true, confirm: '' })
    if (this.w.desk.show() && hidden) this.w.pages({ play: 'rise' })
    if (page === 'setup' || page === 'accounts') this.event('account', { do: 'check' })
  }
  /** You closed it, so it does not come back by itself. The logo is there instead. */
  windowClosed() { if (this.b.page === 'setup') this.keep({ setup: false }); this.set({ deskSeen: false, deskKey: false, confirm: '', page: this.b.page === 'setup' ? 'home' : this.b.page }); this.show() }
  windowSeen(seen: boolean, key: boolean) { this.set({ deskSeen: seen, deskKey: seen && key }) }

  // ---------- the engine ----------
  private begin() { this.set({ stuck: false, notice: '' }); this.w.begin(); this.event('hello', { stops: this.stops }) }
  private event(event: string, o: Json = {}) { this.w.engine({ ...o, event }) }
  /** It ended without being asked to. `why` is for you, if starting again is no use. */
  engineEnded(why = '') {
    this.set({ connected: false, status: 'idle', doing: '', ask: null, you: false, })
    this.halt(); this.endReview(false); this.listen(false, false)
    if (why) { this.say(why); this.set({ stuck: true }) } else setTimeout(() => this.begin(), 700)
  }
  /** Something the engine asks for or tells. */
  async received(o: Json) {
    if (typeof o.op !== 'string') return
    let out: Json
    try { out = await this.do(o.op, o) } catch (e) { out = { error: e instanceof Error ? e.message : String(e) } }
    if (o.id != null) this.w.engine({ ...out, id: o.id })
  }
  private allowed() { const mic = this.w.mic(); this.set({ micAllowed: mic }); return { screen: this.b.screen, control: this.b.control, mic } }
  private halt() { this.halted = true; this.w.hands.send({ op: 'halt' }) }
  /** Whether a text is one of the kinds the engine described: stop, no, yes, open (unfinished) or noise. */
  hits(kind: string, t: string) { return this.words[kind]?.test(t.trim()) ?? false }

  private async do(op: string, o: Json): Promise<Json> {
    // The agent sees and uses what is in front, and this app is not in its pictures. So its window goes first, but not while you are using it.
    if (ON_SCREEN.has(op) && this.w.desk.visible()) {
      const from = uptime()
      try {
        // In front but not touched for a few seconds, it is not needed any more.
        while (this.w.desk.using() && uptime() - this.userAt < 4) {
          if (this.halted) throw new Failure('STOPPED')
          if (uptime() - from > 20) throw new Failure('The user is using the window of OpenDive. Look again in a moment.')
          this.set({ you: true }); await sleep(100)
        }
      } finally { this.set({ you: false }) }
      if (this.w.desk.visible()) { this.w.desk.away(); this.set({ deskSeen: false, deskKey: false }); await sleep(320) }
    }
    const { hands } = this.w
    switch (op) {
      case 'config': {
        for (const k of ['stop', 'no', 'yes', 'open', 'noise']) try { this.words[k] = new RegExp(o[k], 'iu') } catch { /* it stays as it was */ }
        this.w.ears.listenFor({ stop: o.stop, no: o.no, open: o.open })
        this.secrets = String(o.secrets ?? ''); hands.send({ op: 'secrets', secrets: this.secrets }); hands.send({ op: 'speed', speed: o.speed })
        const shortcut = String(o.shortcut ?? this.b.shortcut), new_ = shortcut !== this.b.shortcut || !this.b.connected
        this.set({ model: o.model, speed: o.speed, agent: o.agent, access: o.access, instructions: o.instructions, accounts: o.accounts ?? [], shortcut, connected: true })
        if (new_ && !this.w.shortcut(shortcut)) this.say(`${shortcut.split('+').map(k => k[0].toUpperCase() + k.slice(1)).join('+')} is also used by another app. Choose another shortcut in the settings.`)
        const have = this.allowed()
        this.greet()
        return have
      }
      case 'accounts': {
        const was = this.b.accounts, now = (o.accounts ?? []) as Account[]
        this.set({ accounts: now })
        // You were in the browser or waiting for a download. Here it goes on.
        if (now.some(a => !['checking', 'signing', 'installing', 'leaving'].includes(a.state) && was.some(x => x.id === a.id && ['signing', 'installing'].includes(x.state)))) { if (this.w.desk.visible()) this.w.desk.show(); else this.show() }
        this.greet()
        return {}
      }
      case 'status': return this.allowed()
      case 'listen': this.listen(o.on === true, o.drop !== true); return {}
      case 'state': return this.state(o)
      case 'ask': {
        this.set({ ask: o.ask ? { id: o.ask, title: o.title ?? '', detail: o.detail ?? '', choices: o.choices ?? [] } : null })
        if (question(this.b)) this.show()
        return {}
      }
      case 'resume': if (Number(o.n) >= this.stops) { this.halted = false; hands.send({ op: 'resume' }) } return {}
      case 'halt': this.halt(); this.endReview(false); return {}

      case 'look': {
        const r = await hands.call('look', o.area ? { area: o.area } : { least: o.least, most: o.most })
        // Names that are on the screen are what people talk about.
        if (!o.area) this.w.ears.names([...new Set<string>((r.controls ?? []).map((c: Json) => String(c.name)).filter((n: string) => n.length > 2 && n.length < 32 && /\p{L}/u.test(n)))].slice(0, 40))
        return r
      }
      case 'settle': case 'find': case 'browser': return hands.call(op, o, 60_000)
      case 'target': return hands.call('target', o.x == null ? {} : { x: o.x, y: o.y })
      case 'launch': if (this.halted) throw new Failure('STOPPED'); this.acted = true; return hands.call('launch', { bundle: o.bundle, url: o.url }, 20_000)
      case 'yours': return this.yours()
      case 'click': case 'hover': case 'drag': case 'scroll': case 'type': case 'key': return this.act(op, o)
      case 'review': return { ok: await this.review(String(o.text ?? ''), Number(o.seconds) || 4) }
      case 'draw': {
        const at = (x: number, y: number) => this.w.page(Number(x) || 0, Number(y) || 0)
        const add: Shape[] = (o.shapes ?? []).map((s: Json) => { const a = at(s.x, s.y), c = at(s.x2, s.y2); return { id: ++this.shapes, kind: String(s.kind), x: a.x, y: a.y, x2: c.x, y2: c.y, text: String(s.text ?? ''), color: String(s.color ?? 'red') } })
        this.set({ shapes: [...(o.clear ? [] : this.b.shapes), ...add] })
        return {}
      }
      default: throw new Failure(`Unknown command ${op}`)
    }
  }
  private state(o: Json): Json {
    const was = working(this.b), c: Partial<Board> = {}
    if (o.status) c.status = o.status
    if (typeof o.doing === 'string') c.doing = o.doing
    if (typeof o.reply === 'string') c.reply = o.reply
    this.set(c)
    if (typeof o.notice === 'string') this.say(o.notice)
    this.stir()
    if (working(this.b) && !was) { this.set({ notice: '' }); this.calledOff = this.acted = false; this.w.voice('') }
    if (was && !working(this.b)) { this.doneAt = uptime(); if (!this.b.up && (this.b.reply || this.b.notice)) this.show(); this.finished(); this.over() }
    return {}
  }
  /** You come first: wait until you let go of the mouse and keyboard. */
  private async yours() {
    const from = uptime()
    let used = false
    try {
      while (true) {
        const f = await this.w.hands.call('free')
        used ||= f.used
        if (f.ago >= 0.9 && !this.drafting) return { used }
        used = true; this.set({ you: true })
        if (this.halted) throw new Failure('STOPPED')
        if (uptime() - from > 12) throw new Failure('The user is using the mouse or keyboard. Look again in a moment.')
        await sleep(60)
      }
    } finally { this.set({ you: false }) }
  }
  private async act(op: string, o: Json) {
    if (!o.bundle) throw new Failure('No app was approved.')
    if (this.drafting) throw new Failure('The user is typing to you, so nothing was done. Look again in a moment.')
    const mouse = MOUSE.has(op), path = Array.isArray(o.path) ? o.path as [number, number][] : [], end = path.at(-1) ?? (op === 'drag' ? [o.x2, o.y2] : [o.x, o.y]), { id: _, op: __, ...rest } = o
    this.acted = true
    if (mouse) { this.w.bar.through(true); if (op === 'click') this.w.pages({ play: 'point', ...this.w.page(o.x, o.y) }); this.w.pages({ play: 'swim', ...this.w.page(end[0], end[1]) }) }
    try { return await this.w.hands.call(op, rest, 60_000) } finally { if (mouse) this.w.bar.through(false) }
  }

  // ---------- your voice ----------
  heard(h: Heard) {
    if ('state' in h) this.say(h.state)
    if ('level' in h) this.w.pages({ play: 'level', level: h.level })
    if ('hearing' in h) { this.set({ hearing: h.hearing }); if (h.hearing) this.stir() }
    if ('failed' in h) { this.set({ mic: false, hearing: false }); this.say(h.failed) }
    if ('final' in h) {
      const t = h.final
      // While it only reads to you, "stop" means the reading.
      if (this.hits('stop', t)) { const reads = this.b.speaking; this.w.voice(''); return reads && !working(this.b) ? undefined : this.stopNow(t) }
      if (this.hits('noise', t) || (this.b.speaking && echoes(t, this.reading)) || this.decided(t)) return
      this.w.voice(''); this.understood(); this.spoke = true; this.note('', true); this.event('said', { text: t, ...(h.other ? { other: h.other } : {}) })
    }
  }
  /** "Got it" for a moment. This is all you see of what you said. */
  private understood() { this.set({ heard: true }); clearTimeout(this.got); this.got = setTimeout(() => this.set({ heard: false }), 1100) }
  /** Your answer in the few seconds before a step. Anything but a yes is a change of mind, so the step does not go ahead. Returns true if the words were only that answer, and not also a new instruction. */
  private decided(t: string) {
    if (!this.b.review) return false
    const yes = this.hits('yes', t)
    this.endReview(yes)
    return yes || (t.trim().split(/\s+/).length < 3 && this.hits('no', t))
  }
  /** `keep`: what you were just saying still counts. */
  listen(on: boolean, keep = true) {
    if (on === this.b.mic || (on && !this.b.connected)) return
    const unsent = on ? '' : this.w.ears.unsent()
    this.set({ mic: on, hearing: false, notice: '' }); this.w.pages({ play: 'level', level: 0 })
    if (on) return this.w.ears.start()
    this.w.ears.stop()
    if (keep && unsent) this.heard({ final: unsent })
  }
  /** It takes part in how it went, and reads the answer to you if you had asked aloud. */
  private finished() {
    const { b } = this, aloud = this.spoke && b.aloud
    if (this.calledOff) return
    if (b.status === 'error') return this.w.pages({ play: 'shake' })
    if (aloud && b.reply.trim()) { this.reading = plain(b.reply); this.w.voice(b.reply) }
    // A question is not the end of the job.
    if (b.reply.trim().endsWith('?')) return this.w.pages({ play: 'look' })
    this.spoke = false
    this.w.pages({ play: 'cheer' }); if (this.acted) this.w.pages({ play: 'party' })
  }
  speaking(on: boolean) { this.set({ speaking: on }) }

  // ---------- what you asked for ----------
  /** Writes down that you asked for something. What you say is never written down, only that you said it. */
  private note(t: string, spoken: boolean) {
    const log = [...this.b.log], last = log.at(-1)
    if (working(this.b) && last?.state === 'running') { if (!spoken) log[log.length - 1] = { ...last, asked: [last.asked, t].filter(Boolean).join('\n') }; return this.set({ log }) }
    this.set({ log: [...log.filter(e => e.state !== 'running'), { id: (last?.id ?? 0) + 1, at: Date.now(), spoken, asked: spoken ? '' : t.slice(0, 2000), state: 'running' as const, reply: '' }].slice(-40) })
  }
  /** The task is over: its answer goes next to what you asked. */
  private over() {
    const { b } = this, last = b.log.at(-1)
    if (last?.state === 'running') this.set({ log: [...b.log.slice(0, -1), { ...last, reply: b.reply || b.notice, state: this.calledOff ? 'stopped' : b.status === 'error' ? 'error' : 'done' }] })
  }

  // ---------- what you press ----------
  private stopNow(t = '') {
    // Hands stop here at once; the agent itself is stopped by the engine a moment later.
    this.halt(); this.endReview(false); this.stops++; this.calledOff = true; this.w.voice('')
    // Words after a spoken stop are new. After a press, what you were saying is what you did not want.
    if (!t) this.w.ears.forget()
    this.event('stop', { text: t, n: this.stops })
  }
  pressed(what: string, value: any = ''): void {
    const v = typeof value === 'string' ? value : '', { b, w } = this
    if (!['solid', 'over', 'here', 'tray'].includes(what)) this.stir()
    switch (what) {
      case 'mic':
        if (v === 'on' && missing(b).length) return this.window('setup')
        this.keep({ talks: v === 'on' }); this.set({ writing: false }); this.giveKeys(); return this.listen(v === 'on')
      case 'typing': this.keep({ talks: false }); this.listen(false, false); return this.focusText()
      case 'swap': this.keep({ talks: !b.mic }); this.listen(!b.mic); if (!this.b.mic) this.focusText(); return
      case 'stop': return this.stopNow()
      case 'again': if (b.stuck) this.begin(); return
      // Nothing goes ahead that you can no longer see.
      case 'hide': this.set({ confirm: '' }); this.endReview(false); this.listen(false, false); w.voice(''); return this.hide()
      case 'home': this.keep({ spot: null, screen: null }); this.set({ moved: false }); w.bar.home(); return w.pages({ play: 'rise' })
      case 'spot': if (Array.isArray(value)) { this.keep({ spot: value as [number, number] }); this.set({ moved: true }); w.bar.spot(value as [number, number]) } return
      case 'draft': this.draft = !!v.trim(); this.keyAt = uptime(); return
      case 'over': this.set({ over: value === true }); return
      case 'typed':
        this.draft = false; this.set({ writing: false }); this.giveKeys(); this.spoke = false
        if (this.hits('stop', v)) return this.stopNow(v)
        if (!this.decided(v)) { this.note(v, false); this.event('typed', { text: v }) }
        return
      // From the window. It makes room at once, so the first look already sees the app behind it.
      case 'desk': if (!missing(b).length) { w.desk.away(); this.set({ deskSeen: false, deskKey: false }); this.show() } else this.window('setup'); return this.pressed('typed', v)
      case 'desk-talk':
        if (v === 'off') return this.listen(false)
        if (missing(b).length) return this.window('setup')
        w.desk.away(); this.set({ deskSeen: false, deskKey: false }); this.show(); this.event('opened'); if (this.able) { this.keep({ talks: true }); this.listen(true) }
        return
      case 'shut': return w.desk.close()
      case 'small': return w.desk.small()
      case 'carry': return w.desk.carry(value)
      // The page that gets it ready is done, or put off.
      case 'start': w.desk.close(); return w.pages({ play: 'hop' })
      case 'forget': return this.set({ log: b.log.filter(e => e.state === 'running' && working(b)) })
      case 'allow': this.keep({ setup: true }); return w.open('mic')
      case 'speech': return w.ears.load()
      case 'twice': this.keep({ twice: v === 'yes' }); return w.ears.twice(v === 'yes')
      case 'review': return this.endReview(v === 'yes')
      case 'answer': if (b.ask) { this.event('answer', { ask: b.ask.id, choice: v }); this.set({ ask: null }) } return
      case 'clear': return this.set({ shapes: [] })
      case 'wipe': return this.set({ shapes: b.shapes.filter(s => s.id !== value) })
      // What was drawn belongs to the answer.
      case 'dismiss': w.voice(''); return this.set({ reply: '', notice: '', shapes: [], ...(b.status === 'error' ? { status: 'idle' } : {}) })
      case 'hush': return w.voice('')
      case 'aloud': this.keep({ aloud: v === 'yes' }); if (v !== 'yes') w.voice(''); return this.set({ aloud: v === 'yes' })
      case 'speed': this.set({ speed: v }); w.hands.send({ op: 'speed', speed: v }); return this.event('prefs', { speed: v })
      case 'model': case 'agent': this.set({ [what]: v }); return this.event('prefs', { [what]: v })
      case 'access': {
        // Less access takes effect here at once, whatever is going on.
        if ((b.access === 'full' && v !== 'full') || v === 'none') this.stopNow()
        this.set({ access: v })
        // What you asked for before it was allowed starts with the answer to the open question.
        if (this.b.ask?.id === 'access' && v !== 'none') { this.set({ ask: null }); return this.event('answer', { ask: 'access', choice: v }) }
        return this.event('prefs', { access: v })
      }
      case 'shortcut': return this.event('prefs', { shortcut: v })
      case 'instructions': this.set({ instructions: v }); return this.event('prefs', { instructions: v })
      case 'me': { const me = personal({ ...b.me, ...(typeof value === 'object' ? value : {}) }); this.set({ me }); return this.keep({ me }) }
      case 'page': return this.window(v as Page)
      case 'confirm': return this.set({ confirm: v })
      // "claude console": whose account, and which kind.
      case 'signin': case 'signout': case 'install': case 'cancel': { const [id, way = ''] = v.split(' '); return this.event('account', { do: what, id, way }) }
      case 'update': if (v === 'get') return w.open('update'); return void this.lookForUpdate(true)
      case 'copy': return w.copy(v)
      case 'link': return w.open('link', v)
      case 'menu': return w.menu(v)
      case 'escape': return this.escaped(v)
      case 'quit': this.listen(false, false); this.stopNow(); return w.quit()
    }
  }
  /** Pauses before something that is hard to undo. It goes ahead unless you say no. */
  private async review(t: string, seconds: number): Promise<boolean> {
    if (this.halted) return false
    this.endReview(false)
    const mine = ++this.run
    this.set({ review: { text: t, until: Date.now() + seconds * 1000, seconds } }); this.show(); this.w.pages({ play: 'tink' })
    void (async () => {
      await sleep(seconds * 1000)
      // Someone still talking, typing, or moving to the Cancel button may be saying no.
      const late = uptime()
      while (mine === this.run && uptime() - late < 8 && (this.b.hearing || (this.w.ears.talking() && uptime() - late < 3) || this.drafting || (this.b.over && uptime() - this.userAt < 2))) await sleep(80)
      if (mine === this.run) this.endReview(true)
    })()
    return new Promise(ok => { this.reviewing = ok })
  }
  private endReview(ok: boolean) { this.set({ review: null }); this.run++; const f = this.reviewing; this.reviewing = null; f?.(ok) }

  // ---------- noticing you ----------
  /** You used the mouse (`touched`: clicked) or a key. */
  used(touched: boolean) { this.userAt = uptime(); if (touched) this.touchedAt = this.userAt }
  /** Esc closes what is open: a question in the window or the window, the text field, the card. */
  private escaped(where: string) {
    if (where === 'confirm') this.set({ confirm: '' })
    else if (where === 'desk') this.w.desk.close()
    else if (where === 'writing') { this.set({ writing: false }); this.giveKeys() }
    else if (['answer', 'notice'].includes(card(this.b) ?? '')) this.pressed('dismiss')
    this.escape()
  }
  /** Esc anywhere. Twice within a second stops everything. */
  escape() { this.endReview(false); const now = uptime(); if (now - this.lastEsc < 1) { this.lastEsc = -10; this.stopNow() } else this.lastEsc = now }
  /** On a locked or sleeping PC nobody is there: it does not listen, and it types nothing into the lock screen. */
  locked(on: boolean) { this.set({ seen: !on }); if (on) { this.listen(false, false); this.w.voice(''); if (working(this.b)) this.stopNow() } }
  /** `asked`: you pressed the button, so you are told how it went. */
  async lookForUpdate(asked: boolean) {
    if (this.b.update.state === 'checking') return
    if (asked) this.set({ update: { state: 'checking', version: '', text: '' } })
    const u = await this.w.newest()
    if (asked || u.state !== 'error') this.set({ update: u })
  }
  /** How the ears are doing. */
  speech(s: Partial<Board['speech']>) { this.set({ speech: { ...this.b.speech, ...s } }) }

  private second() {
    const { b } = this, now = uptime()
    if (b.over) this.stirred = now
    if (!b.asleep && phase(b) === 'idle' && now - Math.max(this.stirred, this.keyAt) > 75) this.set({ asleep: true })
    if (b.connected && b.status !== 'error' && b.notice && now - this.noticeAt > 8) this.set({ notice: '' })
    // An answer goes away once you had time to read it and are doing something else.
    if (b.reply && !working(b) && !b.over && !b.speaking && b.status === 'idle' && now - this.doneAt > Math.max(20, b.reply.length / 12) && this.userAt > this.doneAt + 5) this.set({ reply: '' })
    if (b.deskSeen || !b.micAllowed) this.allowed()
  }
  /** At the start, and once it is known whether you are signed in: the page with what is missing. */
  private greet() {
    const { b } = this, left = missing(b)
    if (this.greeted || !b.connected || (b.accounts.some(a => a.id === b.agent && a.state === 'checking') && !left.length)) return
    this.greeted = true
    if (left.length) this.window('setup')
  }
  get touchedLast() { return this.touchedAt }
}
