import { OS, readLines, UserError, WIN } from './util.ts'

/**
 * The line to the app, which shows what is going on, listens, sees the screen and uses the mouse and keyboard.
 * The app starts this engine and talks to it over stdin and stdout, one JSON object per line, so nobody else can take part.
 */
const waiting = new Map<number, { ok(v: any): void; fail(e: Error): void; timer: NodeJS.Timeout }>()
let seq = 0
const write = (m: object) => process.stdout.write(`${JSON.stringify(m)}\n`)
process.stdout.on('error', () => process.exit(0))

const HELP: Record<string, string> = {
  NO_ACCESS: `${OS} has not allowed OpenDive to use the mouse and keyboard. The user has to allow it on the Setup page of the OpenDive window.`,
  // Windows asks for no permission, but it shows nobody its lock screen and its own security questions.
  NO_SCREEN: WIN ? 'Windows does not show this screen to any app. It is locked, or Windows itself is asking something. The user has to do that step.' : 'macOS has not allowed OpenDive to see the screen. The user has to allow it on the Setup page of the OpenDive window.',
  STOPPED: 'The user stopped this.',
}
/** Asks the app to do something and waits for the answer. */
export function call<T = any>(op: string, args: object = {}, timeout = 30_000): Promise<T> {
  const id = ++seq
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => { waiting.delete(id); fail(new UserError('The screen did not answer in time. Try again.')) }, timeout)
    waiting.set(id, { ok, fail, timer })
    write({ ...args, op, id })
  })
}
/** For news that needs no answer. */
export const tell = (op: string, args: object = {}) => { write({ ...args, op }) }

export function listen(onEvent: (name: string, data: any) => void, onEnd: () => void) {
  readLines(process.stdin, line => {
    let m: any
    try { m = JSON.parse(line) } catch { return }
    if (m.event) return onEvent(m.event, m)
    const w = waiting.get(m.id)
    if (!w) return
    waiting.delete(m.id); clearTimeout(w.timer)
    if (m.error) w.fail(new UserError(HELP[m.error] ?? m.error)); else w.ok(m)
  })
  process.stdin.on('end', onEnd)
}
