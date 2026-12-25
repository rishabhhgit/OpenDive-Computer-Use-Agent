import { utilityProcess, type UtilityProcess } from 'electron'
import { closeSync, openSync, rmSync, statSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import type { Board } from '../ui/board.ts'
import type { FromApp } from '../ui/bridge.ts'
import type { FromEars, ToEars } from './hear.ts'
import { fetchModel, have, NEMOTRON, path } from './models.ts'
import type { Heard } from './panel.ts'

/** Looks after everything that listening needs: the model, which is fetched once, the process that reads what you say, and the microphone, which is in the page. */
export class Ears {
  private dir: string; private log: string; private tell: (m: FromApp) => void; private heard: (h: Heard) => void; private state: (s: Board['speech']) => void
  private child: UtilityProcess | null = null; private on = false; private loading: Promise<void> | null = null; private words: ToEars | null = null; private fails = 0; private rest: NodeJS.Timeout | undefined
  /** What is being said and has not been passed on. */
  private now = { talking: false, unsent: '' }
  constructor(data: string, tell: (m: FromApp) => void, heard: (h: Heard) => void, state: (s: Board['speech']) => void) { this.dir = join(data, 'models'); this.log = join(data, 'ears.log'); this.tell = tell; this.heard = heard; this.state = state }
  /** At the start: whether everything is there. Then it gets ready at once, so that your first word is not lost. */
  begin() { const there = have(this.dir, NEMOTRON); this.state({ ready: there, loading: null, problem: '' }); if (there) this.wake() }

  private send(m: ToEars) { this.child?.postMessage(m) }
  private wake() {
    clearTimeout(this.rest)
    if (this.child) return
    try { if (statSync(this.log).size > 1_000_000) rmSync(this.log) } catch { /* there is none yet */ }
    const c = this.child = utilityProcess.fork(join(import.meta.dirname, 'hear.js'), [path(this.dir, NEMOTRON)], { serviceName: 'OpenDive ears', stdio: ['ignore', 'pipe', 'pipe'] }), log = openSync(this.log, 'a', 0o600)
    for (const s of [c.stdout, c.stderr]) s?.on('data', d => { try { writeSync(log, d) } catch { /* the disk is full */ } })
    c.on('message', (m: FromEars) => this.received(m))
    c.on('exit', () => {
      try { closeSync(log) } catch { /* closed already */ }
      if (this.child !== c) return
      this.child = null; this.now = { talking: false, unsent: '' }
      // Once more. If it cannot run here at all, that would only heat the PC.
      if (this.on && ++this.fails < 3) { this.wake(); this.send({ on: true }) } else if (this.on) { this.stop(); this.heard({ failed: 'Listening stopped, because the speech model does not run on this PC. Details are in ears.log. You can type instead.' }) }
    })
    if (this.words) this.send(this.words)
  }
  private received(m: FromEars) {
    if ('ready' in m) { this.fails = 0; if (!this.on) this.later() }
    if ('failed' in m) { this.fails = 9; this.child?.kill(); if (this.on) { this.stop(); this.heard({ failed: `The speech model could not be started: ${m.failed}` }) } return }
    if ('unsent' in m) this.now = m
    if (!this.on) return
    if ('level' in m || 'hearing' in m || 'final' in m) this.heard(m)
  }
  /** After a while without listening it gives its memory back. */
  private later() { clearTimeout(this.rest); this.rest = setTimeout(() => { const c = this.child; this.child = null; c?.kill() }, 15 * 60_000) }

  /** Fetches the model. You can go on meanwhile. */
  load(): Promise<void> {
    this.state({ ready: false, loading: 0, problem: '' })
    return this.loading ??= fetchModel(this.dir, NEMOTRON, p => this.state({ ready: false, loading: p, problem: '' })).then(() => {
      this.state({ ready: true, loading: null, problem: '' }); this.wake(); this.heard({ state: 'I can hear you now. Click the microphone and say what to do.' })
    }, e => { this.state({ ready: false, loading: null, problem: e instanceof Error ? e.message : String(e) }) }).finally(() => { this.loading = null })
  }
  start() {
    if (!have(this.dir, NEMOTRON)) { void this.load(); return this.heard({ failed: 'My ears for Hindi and English are being loaded: 750 MB, only once. You can type meanwhile.' }) }
    this.on = true; this.fails = 0; this.now = { talking: false, unsent: '' }
    this.wake(); this.send({ on: true }); this.tell({ ears: 'start' })
  }
  stop() { if (!this.on) return; this.on = false; this.now = { talking: false, unsent: '' }; this.tell({ ears: 'stop' }); this.send({ on: false }); this.later() }
  forget() { this.now = { talking: this.now.talking, unsent: '' }; this.send({ forget: true }) }
  unsent() { return this.now.unsent }
  talking() { return this.now.talking }
  /** The words that count at once, and whether a "no" does. */
  listenFor(words: { stop: string; no: string; open: string }) { this.words = { words }; this.send(this.words) }
  review(on: boolean) { this.send({ review: on }) }
  /** From the page: sound, or why there is none. */
  from(m: unknown) { if (!this.on) return; if (m instanceof Float32Array) this.send({ sound: m }); else if (typeof m === 'string') { this.stop(); this.heard({ failed: m }) } }
  close() { clearTimeout(this.rest); const c = this.child; this.child = null; c?.kill() }
}
