import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams, type SpawnOptions } from 'node:child_process'
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join, sep } from 'node:path'

/** The engine is the same on both systems. Tests can ask for the Windows side on another one. */
export const WIN = (process.env.OPENDIVE_PLATFORM ?? process.platform) === 'win32'
/** Words that differ in what the user and the model are told. */
export const OS = WIN ? 'Windows' : 'macOS', PC = WIN ? 'PC' : 'Mac', CMD = WIN ? 'ctrl' : 'cmd'

const LOCAL = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local')
export const DATA = process.env.OPENDIVE_DATA ?? (WIN ? join(LOCAL, 'OpenDive') : join(homedir(), 'Library/Application Support/OpenDive'))
mkdirSync(DATA, { recursive: true, mode: 0o700 })
// Where the companies' installers put their programs. An app does not get the PATH of a terminal, and Windows gives a new one only to what starts later.
const PLACES = WIN ? [join(homedir(), '.local/bin'), join(LOCAL, 'Programs/OpenAI/Codex/bin'), join(LOCAL, 'agy/bin'), join(LOCAL, 'Microsoft/WinGet/Links'), join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'npm')] : [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']
const path = () => (process.env.PATH ?? '').split(delimiter).filter(Boolean)
for (const d of PLACES) if (!process.env.OPENDIVE_ONLY_PATH && !path().includes(d)) process.env.PATH = [...path(), d].join(delimiter)

/** An error whose message is meant for the user or the model. */
export class UserError extends Error {}
export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)
export const oneLine = (s: string, n = 140) => clip(s.replace(/\s+/g, ' ').trim(), n)
export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** Where a program is, and what comes before its own arguments. */
function program(cmd: string): string[] | null {
  for (const d of path()) for (const x of !WIN ? [''] : process.platform === 'win32' ? ['.exe', '.cmd'] : ['.exe', '.cmd', '']) {
    const file = join(d, cmd + x)
    try { accessSync(file, constants.X_OK); if (!statSync(file).isFile()) continue } catch { continue }
    const real = x === '.cmd' ? behind(file) : [file]
    if (real) return real
  }
  return null
}
/** On Windows npm puts a small batch file in the place of a program. It needs a shell, so this reads what it would start. */
function behind(file: string): string[] | null {
  const at = [...readFileSync(file, 'utf8').matchAll(/"%(?:~dp0|dp0%)\\?([^"%]+)"/g)].map(m => m[1].replaceAll('\\', sep)).filter(p => !/^node(\.exe)?$/i.test(p)).at(-1)
  const real = at && join(dirname(file), at)
  if (!real || !existsSync(real)) return null
  const node = /\.exe$/i.test(real) ? '' : [dirname(file), ...path()].map(d => join(d, 'node.exe')).find(existsSync)
  return node === undefined ? null : [node, real].filter(Boolean)
}
export const onPath = (cmd: string) => !!program(cmd)
/** Starts a program, and never with a window of its own. */
export function launch(cmd: string, args: string[], options: SpawnOptions = {}): ChildProcessWithoutNullStreams {
  const [file, ...first] = program(cmd) ?? [cmd]
  return spawn(file, [...first, ...args], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, ...options }) as ChildProcessWithoutNullStreams
}
/** The user's environment without the marks of another agent session this may have been started from. PowerShell 7 leaves a list of its own modules, over which the older PowerShell of Windows stumbles. */
export function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const nested = !!process.env.CLAUDECODE, env: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(process.env)) if (k !== 'CLAUDECODE' && k !== 'ELECTRON_RUN_AS_NODE' && !/^PSModulePath$/i.test(k) && !k.startsWith('OPENDIVE_') && !(nested && /^CLAUDE_CODE_(?!USE_)/.test(k))) env[k] = v
  return { ...env, ...extra }
}
/** Calls `onLine` for every complete line. */
export function readLines(from: NodeJS.ReadableStream, onLine: (line: string) => void) {
  let parts: string[] = []
  from.setEncoding('utf8')
  from.on('data', (d: string) => {
    let at = 0
    for (let i = d.indexOf('\n'); i >= 0; i = d.indexOf('\n', at)) {
      parts.push(d.slice(at, i)); at = i + 1
      const line = parts.join(''); parts = []
      if (line.trim()) onLine(line)
    }
    if (at < d.length) parts.push(d.slice(at))
  })
}
/** Windows has no way to ask a program to end, and what it started would stay. */
export const killTree = (child: ChildProcess) => { if (child.pid) spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill()) }
export function end(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode) return
  child.stdin?.end()
  if (process.platform === 'win32') return killTree(child)
  child.kill('SIGTERM')
  setTimeout(() => { if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL') }, 3000).unref()
}
