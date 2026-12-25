import { app, utilityProcess, type UtilityProcess } from 'electron'
import { closeSync, existsSync, openSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { totalmem } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fetchFile, FINDER, have, NEMOTRON, path, QWEN, SRAVAANI } from '../../engine/ears/fetch.ts'
import type { Board } from '../ui/board.ts'
import type { FromApp } from '../ui/bridge.ts'
import type { FromEars, ToEars } from './hear.ts'
import type { Heard } from './panel.ts'

/** The speech library is a program of its own beside the app's archive, because Windows cannot start anything from inside that. */
const LIBRARY = pathToFileURL(join(app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : join(import.meta.dirname, '../..'), 'node_modules/transcribe-cpp/dist/index.js')).href

/** Looks after everything that listening needs: the model, which is fetched once, the process that reads what you say, and the microphone, which is in the page. */
export class Ears {
  private dir: string; private log: string; private limited: () => Promise<boolean>; private tell: (m: FromApp) => void; private heard: (h: Heard) => void; private state: (s: Partial<Board['speech']>) => void
  private child: UtilityProcess | null = null; private on = false; private ready = false; private plain: boolean; private mark: string; private never: string; private loading: Promise<void> | null = null; private words: ToEars | null = null; private fails = 0; private rest: NodeJS.Timeout | undefined
  /** What is being said and has not been passed on. */
  private now = { talking: false, unsent: '' }
  /** The languages of India are likely spoken here. */
  private india: boolean
  constructor(data: string, twice: boolean, india: boolean, tell: (m: FromApp) => void, heard: (h: Heard) => void, state: (s: Partial<Board['speech']>) => void, limited: () => Promise<boolean>) { this.limited = limited; this.want = twice; this.dir = join(data, 'models'); this.india = india || existsSync(`${path(this.dir, SRAVAANI)}.part`); this.mark = join(data, 'models', 'without-graphics-card.txt'); this.never = join(data, 'models', 'without-second-listener.txt'); this.slow = existsSync(this.never); this.plain = existsSync(this.mark); this.log = join(data, 'ears.log'); this.tell = tell; this.heard = heard; this.state = state }
  /** At the start: whether everything is there. Then it gets ready at once, so that your first word is not lost. */
  begin() { this.show(); if (have(this.dir, NEMOTRON)) this.wake() }

  private send(m: ToEars) { this.child?.postMessage(m) }
  private wake() {
    clearTimeout(this.rest)
    if (this.child) return
    try { if (statSync(this.log).size > 1_000_000) rmSync(this.log) } catch { /* there is none yet */ }
    const c = this.child = utilityProcess.fork(join(import.meta.dirname, 'hear.js'), [path(this.dir, NEMOTRON), LIBRARY], { serviceName: 'OpenDive ears', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(this.plain ? { TRANSCRIBE_BACKENDS: 'cpu' } : {}) } }), log = openSync(this.log, 'a', 0o600)
    for (const s of [c.stdout, c.stderr]) s?.on('data', d => { try { writeSync(log, d) } catch { /* the disk is full */ } })
    c.on('message', (m: FromEars) => this.received(m))
    c.on('exit', () => {
      try { closeSync(log) } catch { /* closed already */ }
      if (this.child !== c) return
      this.child = null; this.now = { talking: false, unsent: '' }
      // Some drivers of graphics cards end the program that uses them. From then on it does without the card.
      if (!this.ready && !this.plain) { this.plain = true; try { writeFileSync(this.mark, 'The driver of the graphics card ended the speech model, so it uses the processor. Delete this file to try the card again.\n') } catch { /* then it finds out again the next time */ } this.fails = 0; this.wake(); if (this.on) this.send({ on: true }); return }
      // Once more. If it cannot run here at all, that would only heat the PC.
      if (this.on && ++this.fails < 3) { this.wake(); this.send({ on: true }) } else if (this.on) { this.stop(); this.heard({ failed: 'Listening stopped, because the speech model does not run on this PC. Details are in ears.log. You can type instead.' }) }
    })
    this.ready = false; this.given.clear()
    if (this.words) this.send(this.words)
    this.give()
  }
  /** The other models it has got so far, each once. */
  private given = new Set<string>()
  private give() { for (const [m, as] of [[FINDER, 'which'], [SRAVAANI, 'india']] as const) if (this.child && !this.given.has(as) && have(this.dir, m)) { this.given.add(as); this.send(as === 'which' ? { which: path(this.dir, m) } : { india: path(this.dir, m) }) } }
  private received(m: FromEars) {
    if ('ready' in m) { this.ready = true; this.fails = 0; this.pace = m.pace; void this.more(); if (!this.on) this.later() }
    // Somebody speaks one of them here after all.
    if ('spoken' in m) { this.india = true; void this.more(false, new Intl.DisplayNames(['en'], { type: 'language' }).of(m.spoken)); return }
    if ('failed' in m) { this.ready = true; this.fails = 9; this.child?.kill(); if (this.on) { this.stop(); this.heard({ failed: `The speech model could not be started: ${m.failed}` }) } return }
    if ('second' in m) { if (!m.second) this.tooSlow(); return this.show() }
    if ('unsent' in m) this.now = m
    // It is passed on now. If you switch the microphone off in this very moment, it must not go out a second time.
    if ('final' in m) this.now = { talking: this.now.talking, unsent: '' }
    if (!this.on) return
    if ('level' in m || 'hearing' in m || 'maybe' in m || 'final' in m) this.heard(m)
  }
  /** What it needs besides the first model, one after the other. The connection of a phone is not for that, unless you ask for it. `spoken`: a language that somebody has just spoken and that is still missing. */
  private async more(asked = false, spoken = ''): Promise<void> {
    const missing = () => !have(this.dir, FINDER) || (this.india && !have(this.dir, SRAVAANI))
    if (missing() && !this.getting) {
      const wait = !asked && await this.limited()
      if (spoken) this.heard({ state: wait ? `That sounds like ${spoken}. For that I have to load 660 MB once, see Languages in the settings.` : `That sounds like ${spoken}. I load my ears for it now: 660 MB, only once.` })
      if (!wait && !this.getting) {
        const { signal } = this.getting = new AbortController()
        try {
          await fetchFile(this.dir, FINDER, () => {}, fetch, signal); this.give()
          if (this.india && !have(this.dir, SRAVAANI)) { this.part = 0; this.show(); await fetchFile(this.dir, SRAVAANI, p => { this.part = p; this.show() }, fetch, signal); this.give(); this.heard({ state: 'I understand Marathi, Tamil and 10 more languages of India now.' }) }
        } catch (e) { console.error(e); if (asked || spoken) this.heard({ state: e instanceof Error ? e.message : String(e) }) } finally { this.getting = null; this.part = null }
      }
    }
    this.show(); await this.again()
  }
  private getting: AbortController | null = null; private part: number | null = null
  /** You want the languages of India. */
  addIndia() { this.india = true; void this.more(true) }
  /** A second, slower model that seldom mishears a name. It comes by itself, but only on a PC that is quick and has room for it: its download is twice as large. */
  private pace = 9; private slow: boolean; private want: boolean; private second: AbortController | null = null
  private get able() { return !this.slow && this.pace < 0.46 && totalmem() > 11e9 }
  /** It goes again, and is not loaded a second time. */
  private tooSlow() { this.slow = true; rmSync(path(this.dir, QWEN), { force: true }); try { writeFileSync(this.never, 'The second listener was too slow on this PC, so it was removed. Delete this file to try it again.\n') } catch { /* then it finds out again the next time */ } }
  private async again(asked = false) {
    if (!this.want || !this.able) return this.show()
    if (have(this.dir, QWEN)) { this.show(); return this.send({ second: path(this.dir, QWEN) }) }
    if (this.second) return
    // A connection with a limit is not for a large download that nobody asked for.
    if (!asked && await this.limited()) return this.show()
    if (this.second || !this.want) return
    const mine = this.second = new AbortController(), show = (part: number) => { if (this.second === mine) this.show(part) }
    show(0)
    fetchFile(this.dir, QWEN, show, fetch, mine.signal).then(() => { if (this.second !== mine) return; this.second = null; this.show(); if (this.child) this.send({ second: path(this.dir, QWEN) }) }, e => { if (this.second === mine) { this.second = null; console.error(e); this.show() } })
  }
  /** Whether you want the second one. */
  twice(on: boolean) { this.want = on; if (on) return void this.again(true); this.second?.abort(); this.second = null; this.send({ second: null }); this.show() }
  private show(part?: number) { this.state({ ready: have(this.dir, NEMOTRON), loading: null, problem: '', india: have(this.dir, SRAVAANI) ? 'on' : this.part !== null ? 'loading' : this.india ? 'waiting' : 'off', indiaPart: this.part ?? 0, twice: !this.want ? 'off' : part !== undefined || this.second ? 'loading' : have(this.dir, QWEN) && !this.slow ? 'on' : this.pace < 9 && !this.able ? 'slow' : 'waiting', part: part ?? 0 }) }
  names(names: string[]) { this.send({ names }) }
  /** After a while without listening it gives its memory back. It is ready again within one or two seconds, and what you say meanwhile is kept. */
  private later() { clearTimeout(this.rest); this.rest = setTimeout(() => { const c = this.child; this.child = null; c?.kill() }, 3 * 60_000) }

  /** Fetches the model. You can go on meanwhile. */
  load(): Promise<void> {
    this.state({ ready: false, loading: 0, problem: '' })
    return this.loading ??= fetchFile(this.dir, NEMOTRON, p => this.state({ ready: false, loading: p, problem: '' })).then(() => {
      this.state({ ready: true, loading: null, problem: '' }); this.wake(); this.heard({ state: 'I can hear you now. Click the microphone and say what to do.' })
    }, e => { this.state({ ready: false, loading: null, problem: e instanceof Error ? e.message : String(e) }) }).finally(() => { this.loading = null })
  }
  start() {
    if (!have(this.dir, NEMOTRON)) { void this.load(); return this.heard({ failed: 'My ears are being loaded: 750 MB, only once. You can type meanwhile.' }) }
    this.on = true; this.fails = 0; this.now = { talking: false, unsent: '' }
    this.wake(); this.send({ on: true }); this.tell({ ears: 'start' })
  }
  stop() { if (!this.on) return; this.on = false; this.now = { talking: false, unsent: '' }; this.tell({ ears: 'stop' }); this.send({ on: false }); this.later() }
  forget() { this.now = { talking: this.now.talking, unsent: '' }; this.send({ forget: true }) }
  /** What was said is clear already. */
  take(text: string) { this.send({ take: text }) }
  unsent() { return this.now.unsent }
  talking() { return this.now.talking }
  /** The words that count at once, and whether a "no" does. */
  listenFor(words: { stop: string; no: string; open: string }) { this.words = { words }; this.send(this.words) }
  review(on: boolean) { this.send({ review: on }) }
  /** From the page: sound, or why there is none. */
  from(m: unknown) { if (!this.on) return; if (m instanceof Float32Array) this.send({ sound: m }); else if (typeof m === 'string') { this.stop(); this.heard({ failed: m }) } }
  close() { clearTimeout(this.rest); this.second?.abort(); this.getting?.abort(); const c = this.child; this.child = null; c?.kill() }
}
