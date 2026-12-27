import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { readLines } from '../engine/util.ts'

export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
export async function until<T>(f: () => T | Promise<T>, what: string, ms = 6000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(15)) { const v = await f(); if (v) return v as NonNullable<T> }
  throw new Error(`Waited too long for ${what}`)
}
const START = { app: 'Notes', bundle: 'com.apple.Notes', title: 'My note', controls: [] as object[], texts: [] as object[], /** What is there after so many scrolls. */ pages: [] as { texts: object[]; controls: object[] }[], /** What is really at a place. */ under: null as null | ((x: number, y: number) => string), sees: true, control: true, label: '', kind: 'button', image: '' }
type Screen = typeof START & {
  /** The user clicked or pressed a key since the agent last looked; `touch`: they will while the screen settles; `always`: they never stop; `writing`: to the agent. */
  used: boolean; touch: boolean; always: boolean; writing: boolean
  /** The app they went to meanwhile; `lost`: the one before cannot be brought back. */
  away: { app: string; bundle: string; title: string } | null; lost: boolean
  /** How long each click, key press or text takes. */
  slow: number
  /** The user says no to a review; `hold`: the review stays open; `changes`: what is in front when it ends. */
  deny: boolean; hold: boolean; changes: Partial<Screen>
  /** An app that is told to quit asks something first. */
  stays: boolean
}

/** Runs the real engine and plays the Mac app: it has a screen, notes what it is told to do, and passes on what the user says. */
export class Mac {
  dir = mkdtempSync(join(tmpdir(), 'opendive-test-'))
  /** What was done on the screen, and everything the panel was told. */
  actions: any[] = []; told: any[] = []; config: any = {}
  child!: ChildProcess
  errors = ''
  private s: Partial<Screen> = {}
  private halted = true; private haltedAt = 0; private stops = 0; private reviewed: ((ok: boolean) => void) | null = null
  private scrolled = 0
  /** What was in front when the agent last looked. */
  private front: object | null = null
  private env: Record<string, string>
  private engine: string
  constructor(env: Record<string, string> = {}, engine = join(import.meta.dirname, '../engine')) { this.env = env; this.engine = engine }

  get screen(): Partial<Screen> { return { ...START, ...this.s } }
  /** What is on it from now on. */
  set screen(s: Partial<Screen>) { this.s = s }
  async start() {
    const child = this.child = spawn(process.execPath, [join(this.engine, 'main.ts')], { env: { ...process.env, PATH: [join(import.meta.dirname, 'bin'), process.env.PATH].join(delimiter), OPENDIVE_DATA: this.dir, OPENDIVE_ONLY_PATH: '1', OPENDIVE_WATCH_SECONDS: '0.3', HOME: join(this.dir, 'home'), OPENDIVE_REVIEW_SECONDS: '0.2', OPENDIVE_FILES: join(this.dir, 'home'), OPENDIVE_WAIT_SECONDS: '1', ...this.env } })
    child.stderr!.on('data', d => { this.errors += d })
    mkdirSync(join(this.dir, 'home'), { recursive: true })
    this.config = {}
    readLines(child.stdout!, line => { if (child === this.child) void this.run(JSON.parse(line)) })
    this.event({ event: 'hello', stops: this.stops })
    await until(() => this.config.stop, 'the engine')
    return this
  }
  private write(o: object) { if (this.child.stdin!.writable) this.child.stdin!.write(`${JSON.stringify(o)}\n`) }
  event(o: object) { this.write(o) }
  private async run(m: any) {
    const begun = Date.now(), slow = this.screen.slow
    if (slow && ['click', 'type', 'key', 'drag'].includes(m.op)) await sleep(slow)
    const r = await this.answer(m, begun)
    if (m.id) this.write({ ...r, id: m.id })
  }
  private answer(m: any, begun: number): any {
    const s = this.screen
    switch (m.op) {
      case 'config': this.config = m; this.told.push(m); return this.allowed()
      case 'status': return this.allowed()
      case 'state': case 'ask': case 'listen': case 'accounts': case 'update': this.told.push(m); return {}
      case 'draw': this.told.push(m); return {}
      case 'resume': if (m.n >= this.stops) this.halted = false; return {}
      case 'halt': this.stopHands(); return {}
      case 'settle': if (s.touch) this.s = { ...this.s, touch: false, used: true }; return {}
      case 'yours': { const used = !!s.used || !!s.always; if (s.used) this.s = { ...this.s, used: false }; return { used, writing: !!s.writing, front: s.away ?? this.front ?? { app: s.app, bundle: s.bundle, title: s.title } } }
      case 'bring': this.actions.push(m); if (!s.lost) this.s = { ...this.s, away: null }; return { ok: !s.lost }
      case 'look': if (!m.area) this.front = s.away ?? { app: s.app, bundle: s.bundle, title: s.title }; return { image: s.image ? readFileSync(s.image).toString('base64') : Buffer.from(m.area ? 'part' : 'jpg').toString('base64'), width: 1280, height: 800, screenWidth: 1440, screenHeight: 900, front: s.away ?? { app: s.app, bundle: s.bundle, title: s.title }, controls: s.controls, texts: s.texts, ...s.pages?.[Math.min(this.scrolled, s.pages.length - 1)], area: m.area }
      case 'target': return { app: s.app, bundle: s.bundle, title: s.title, ...s.away, label: m.x != null && s.under ? s.under(m.x, m.y) : s.label, kind: s.kind }
      case 'find': return m.app === 'Nothing' ? { error: 'There is no app called "Nothing".' } : { app: m.app, bundle: `test.${m.app.toLowerCase()}` }
      case 'browser': return { app: 'Safari', bundle: 'com.apple.Safari' }
      case 'opener': return /\.pdf$/.test(m.file) ? { app: 'Preview', bundle: 'com.apple.Preview' } : /\.\w+$/.test(m.file) ? { app: 'TextEdit', bundle: 'com.apple.TextEdit' } : { app: 'Finder', bundle: 'com.apple.finder' }
      case 'quit': if (this.halted) return { error: 'STOPPED' }; this.actions.push(m); return { done: !s.stays }
    }
    if (this.halted || this.haltedAt > begun) return { error: 'STOPPED' }
    this.actions.push(m); if (m.op === 'scroll') this.scrolled++
    if (m.op === 'review') return new Promise(done => {
      this.reviewed = ok => { this.reviewed = null; if (s.changes) this.s = s.changes; done({ ok }) }
      if (!s.hold) this.reviewed(!s.deny)
    })
    return s.control ? {} : { error: 'NO_ACCESS' }
  }
  private allowed() { const s = this.screen; return { screen: s.sees, control: s.control, mic: true } }
  private stopHands() { this.halted = true; this.haltedAt = Date.now(); this.reviewed?.(false) }
  /** Like the real app: "stop" stops the hands at once, and an answer to a review is not passed on. */
  private hear(event: string, text: string) {
    const is = (kind: string) => new RegExp(this.config[kind], 'iu').test(text.trim())
    if (is('stop')) return this.stop(text)
    if (this.reviewed) { const yes = is('yes'); this.reviewed(yes); if (yes || (text.trim().split(' ').length < 3 && is('no'))) return }
    this.event({ event, text })
  }
  say(text: string) { this.hear('said', text) }
  type(text: string) { this.hear('typed', text) }
  stop(text = '') { this.stopHands(); this.event({ event: 'stop', text, n: ++this.stops }) }
  allow() { this.event({ event: 'permissions', ...this.allowed() }) }
  prefs(o: object) { this.event({ event: 'prefs', ...o }) }
  async access(access: string) { this.prefs({ access }); await until(() => this.config.access === access, `access ${access}`) }

  /** What the panel shows now. */
  get state() { return Object.assign({ status: 'idle', doing: '', reply: '', notice: '', job: '' }, ...this.told.filter(m => m.op === 'state')) as { status: string; doing: string; reply: string; notice: string; job: string } }
  get ask() { return this.told.findLast(m => m.op === 'ask') }
  /** One of the three accounts as the panel shows it. */
  account(id: string) { return (this.told.findLast(m => m.accounts) ?? this.config).accounts.find((a: any) => a.id === id) as { state: string; detail: string; problem: boolean; title: string } }
  log(f: string): any[] { const p = join(this.dir, f); return existsSync(p) ? readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [] }
  /** What the model was given to do so far. */
  get prompts(): string[] { return this.log('prompts.log') }
  async idle() { await until(() => !['running', 'waiting'].includes(this.state.status), 'the end') }
  /** Gives it a task and returns the answer. */
  async do(text: string): Promise<string> {
    const before = this.told.length
    this.type(text)
    await until(() => { const s = this.told.slice(before).filter(m => m.op === 'state' && m.status); return s.some(m => m.status === 'running') && !['running', 'waiting'].includes(s.at(-1).status) }, `the answer to ${text}`, 12_000)
    return this.state.reply
  }
  /** A task that goes on until it is stopped, so the tools can be used the way the model does. */
  async task(text = 'HANG') { const n = this.prompts.length; this.type(text); await until(() => this.prompts.length > n && this.state.status === 'running' && this.state.doing, 'the task'); await this.use('look') }
  async rpc(method: string, params = {}, signal?: AbortSignal) {
    const { url } = JSON.parse(readFileSync(join(this.dir, 'tools.json'), 'utf8')).mcpServers.mac
    return ((await (await fetch(url, { method: 'POST', signal, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()) as any).result
  }
  async use(name: string, args = {}, signal?: AbortSignal) {
    const r = await this.rpc('tools/call', { name, arguments: args }, signal), texts = r.content.filter((c: any) => c.type === 'text').map((c: any) => c.text as string)
    return { error: !!r.isError, text: texts.join('\n') as string, first: texts[0] as string, image: r.content.find((c: any) => c.type === 'image') }
  }
  act(...steps: object[]) { return this.use('do', { steps }) }
  /** Stops the task and forgets what happened, ready for the next test. */
  async reset() {
    if (['running', 'waiting'].includes(this.state.status)) { this.stop(); await this.idle() }
    this.screen = {}; this.actions = []; this.told = []; this.scrolled = 0
  }
  async end() { this.child.stdin!.end(); await until(() => this.child.exitCode !== null || this.child.signalCode, 'the engine to end') }
  async restart() { await this.end(); await this.start() }
  async close() { await this.end().catch(() => this.child.kill('SIGKILL')); rmSync(this.dir, { recursive: true, force: true }) }
  write_(file: string, text: string) { writeFileSync(join(this.dir, file), text) }
}
