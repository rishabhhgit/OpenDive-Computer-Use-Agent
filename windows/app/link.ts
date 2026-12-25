import { spawn, type ChildProcess } from 'node:child_process'
import { openSync, rmSync, statSync } from 'node:fs'
import { readLines } from '../../engine/util.ts'

/** What goes wrong in a way the agent or the user can understand. */
export class Failure extends Error {}
type Json = Record<string, any>

/** A program of its own that talks over its input and output, one JSON object per line: the engine, and the hands. */
export class Link {
  /** What it tells or asks by itself, and that it ended without being asked to. */
  received: (m: Json) => void = () => {}; ended: () => void = () => {}
  private child: ChildProcess | null = null; private seq = 0; private waits = new Map<number, { ok(m: Json): void; fail(e: Error): void; timer: NodeJS.Timeout }>()
  /** `log`: where its errors are written. */
  start(file: string, args: string[], env: NodeJS.ProcessEnv, log: string) {
    try { if (statSync(log).size > 1_000_000) rmSync(log) } catch { /* there is none yet */ }
    const c = this.child = spawn(file, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', openSync(log, 'a', 0o600)] })
    const over = () => { if (this.child !== c) return; this.child = null; for (const w of this.waits.values()) { clearTimeout(w.timer); w.fail(new Failure('It ended.')) } this.waits.clear(); this.ended() }
    c.on('error', over); c.on('close', over); c.stdin!.on('error', () => {})
    readLines(c.stdout!, line => {
      if (this.child !== c) return
      let m: Json
      try { m = JSON.parse(line) } catch { return }
      // An answer has only a number. Everything else has a name.
      const w = m.op || m.event ? undefined : this.waits.get(m.id)
      if (!w) return this.received(m)
      this.waits.delete(m.id); clearTimeout(w.timer)
      if (m.error) w.fail(new Failure(m.error)); else w.ok(m)
    })
  }
  get running() { return !!this.child }
  send(m: Json) { if (this.child?.stdin?.writable) this.child.stdin.write(`${JSON.stringify(m)}\n`) }
  /** Asks it to do something and waits for the answer. */
  call<T = Json>(op: string, args: Json = {}, ms = 30_000): Promise<T> {
    const id = ++this.seq
    return new Promise((ok, fail) => {
      if (!this.child) return fail(new Failure('The part that sees the screen is not running. Try again in a moment.'))
      this.waits.set(id, { ok: ok as (m: Json) => void, fail, timer: setTimeout(() => { this.waits.delete(id); fail(new Failure('Windows did not answer in time. Try again.')) }, ms) })
      this.send({ ...args, op, id })
    })
  }
  /** It ends by itself when its input closes. */
  stop() { const c = this.child; this.child = null; c?.stdin?.end() }
}
