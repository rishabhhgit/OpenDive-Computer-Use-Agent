import type { ChildProcess } from 'node:child_process'
import { cleanEnv, clip, DATA, killTree, launch, onPath, PC, sleep, WIN } from './util.ts'

export const IDS = ['claude', 'codex', 'gemini'] as const
export type AgentId = (typeof IDS)[number]
export const isAgent = (x: unknown): x is AgentId => IDS.includes(x as AgentId)

/**
 * Each company has its own program, and that program does the signing in: it opens the browser, keeps the sign-in and talks to the company.
 * This app only starts it, unchanged, and asks whether somebody is signed in. It never sees a password, a code or a token.
 */
interface Program {
  title: string; company: string; cmd: string; program: string
  status: string[]; login: string[]; logout: string[]
  /** Their own installer, the shell it is written for, and the one for Windows. */
  installer: [url: string, shell: string, windows: string]
  /** What to know before signing in, if there is anything. */
  before?: string
  /** The kinds of accounts its sign-in knows, if there is more than one, and what each adds to the command. */
  ways?: { id: string; title: string; args: string[] }[]
  after: string
}
export const PROGRAMS: Record<AgentId, Program> = {
  claude: {
    title: 'Claude', company: 'Anthropic', cmd: 'claude', program: 'Claude Code', status: ['auth', 'status'], login: ['auth', 'login'], logout: ['auth', 'logout'],
    installer: ['https://claude.ai/install.sh', 'bash', 'https://claude.ai/install.ps1'], after: 'This also signs you out of Claude Code in your terminal.',
    before: 'Both open Anthropic’s own sign-in in Claude Code. An API account from the Claude Console is billed by use, and it is the kind Anthropic asks apps like this one to use. A Claude plan counts toward the limits of your plan.',
    ways: [{ id: 'console', title: 'API account', args: ['--console'] }, { id: 'plan', title: 'Claude plan', args: [] }],
  },
  codex: {
    title: 'ChatGPT', company: 'OpenAI', cmd: 'codex', program: 'Codex', status: ['login', 'status'], login: ['login'], logout: ['logout'],
    installer: ['https://chatgpt.com/codex/install.sh', 'sh', 'https://chatgpt.com/codex/install.ps1'], after: 'This also signs you out of Codex in your terminal.',
  },
  gemini: {
    title: 'Gemini', company: 'Google', cmd: 'agy', program: 'Antigravity CLI', status: ['login', '--status'], login: ['login'], logout: ['logout'],
    installer: ['https://antigravity.google/cli/install.sh', 'bash', 'https://antigravity.google/cli/install.ps1'], after: `This also signs you out of Google Antigravity on this ${PC}.`,
    before: 'With a personal account, Google may use what you say and pictures of your screen to improve its products, and people may review them. You can turn that off in the settings of Antigravity.',
  },
}

/** unknown: its program did not say. Then a task simply tries. */
type State = 'checking' | 'unknown' | 'missing' | 'out' | 'in' | 'signing' | 'installing' | 'leaving'
interface Account { state: State; detail: string; problem: string }
const accounts = Object.fromEntries(IDS.map(id => [id, { state: 'checking', detail: '', problem: '' }])) as Record<AgentId, Account>
const WATCH = Number(process.env.OPENDIVE_WATCH_SECONDS ?? 4) * 1000
/** What is going on for an account: signing in, signing out or installing. */
const at = new Map<AgentId, ChildProcess>()
interface Hooks { changed(): void; signedIn(id: AgentId): void }
let hooks: Hooks = { changed() {}, signedIn() {} }
export const init = (h: Hooks) => { hooks = h }

export const state = (id: AgentId) => accounts[id].state
/** Nothing can be done with it until the user has signed in. */
export const blocked = (id: AgentId) => ['missing', 'out', 'signing', 'installing', 'leaving'].includes(accounts[id].state)
/** For the panel. */
export const list = () => IDS.map(id => {
  const p = PROGRAMS[id], a = accounts[id]
  const detail = a.problem || a.detail || { checking: 'Checking…', unknown: '', missing: `Needs ${p.program} from ${p.company}`, out: 'Not signed in', in: 'Signed in', signing: 'Finish in your browser', installing: 'Installing. This can take a minute', leaving: 'Signing out…' }[a.state]
  return { id, title: p.title, company: p.company, state: a.state, detail, problem: !!a.problem, install: `This downloads ${p.program} from ${p.company} and runs its installer.`, signin: p.before ?? '', ways: (p.ways ?? []).map(({ id, title }) => ({ id, title })), signout: p.after }
})
function set(id: AgentId, state: State, detail = '', problem = '') {
  const a = accounts[id]
  if (a.state === state && a.detail === detail && a.problem === problem) return
  accounts[id] = { state, detail, problem }
  hooks.changed()
}

/** Ends it together with everything it has started, such as a download. */
function quit(child: ChildProcess) {
  if (process.platform === 'win32') return killTree(child)
  const to = (s: NodeJS.Signals) => { try { if (child.pid) process.kill(-child.pid, s) } catch { /* it has ended */ } }
  to('SIGTERM')
  setTimeout(() => { if (child.exitCode === null && !child.signalCode) to('SIGKILL') }, 3000).unref()
}
function run(cmd: string, args: string[], seconds: number, env: Record<string, string> = {}) {
  // Its input stays open, because some of them would take a closed one as "never mind".
  const child = launch(cmd, args, { cwd: DATA, env: cleanEnv(env), detached: process.platform !== 'win32' })
  let out = ''
  const timer = setTimeout(() => quit(child), seconds * 1000)
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { out = (out + d).slice(-20_000) })
  child.stdin.on('error', () => {})
  const done = new Promise<{ code: number | null; out: string }>(ok => {
    child.on('error', e => { clearTimeout(timer); ok({ code: null, out: e.message }) })
    child.on('close', code => { clearTimeout(timer); ok({ code, out }) })
  })
  return { child, done }
}

/** What a program answers when asked whether somebody is signed in. */
function read(id: AgentId, code: number | null, out: string): [State, string] {
  if (id === 'claude') {
    try {
      const s = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)), plan = typeof s.subscriptionType === 'string' ? s.subscriptionType : ''
      // With a cloud provider there is no Claude account to sign in to.
      if (!s.loggedIn) return [s.apiProvider && s.apiProvider !== 'firstParty' ? 'in' : 'out', '']
      return ['in', plan ? `Signed in, ${plan[0].toUpperCase()}${plan.slice(1)} plan` : /key/i.test(s.authMethod ?? '') ? 'Signed in with an API key' : '']
    } catch { return ['unknown', ''] }
  }
  if (code === 0) return ['in', /api key/i.test(out) ? 'Signed in with an API key' : '']
  return [/not (signed|logged) in/i.test(out) ? 'out' : 'unknown', '']
}
const ask = (id: AgentId) => run(PROGRAMS[id].cmd, PROGRAMS[id].status, 15).done.then(({ code, out }) => read(id, code, out))
const checks = new Map<AgentId, Promise<void>>()
/** Asks its program whether somebody is signed in. */
export function check(id: AgentId): Promise<void> {
  if (at.has(id)) return Promise.resolve()
  if (!onPath(PROGRAMS[id].cmd)) { set(id, 'missing', '', accounts[id].state === 'missing' ? accounts[id].problem : ''); return Promise.resolve() }
  const going = checks.get(id)
  if (going) return going
  const p = ask(id).then(([state, detail]) => {
    checks.delete(id)
    if (at.has(id)) return
    set(id, state, detail, state === 'out' && accounts[id].state === 'out' ? accounts[id].problem : '')
  })
  checks.set(id, p)
  return p
}
export const checkAll = () => Promise.all(IDS.map(check))
/** A task found out that nobody is signed in. */
export function expired(id: AgentId) { if (!at.has(id)) set(id, 'out', '', 'The sign-in has expired') }

/** Runs one of its commands and looks afterwards what has changed. */
async function start(id: AgentId, state: State, cmd: string, args: string[], seconds: number, env?: Record<string, string>) {
  if (at.has(id)) return null
  const { child, done } = run(cmd, args, seconds, env)
  at.set(id, child)
  set(id, state)
  const r = await done
  // Cancelled, and possibly started again meanwhile.
  if (at.get(id) !== child) return null
  at.delete(id)
  await checks.get(id)
  await check(id)
  return r
}
/** Opens the company's own page in the browser and waits until the user is done there. */
export async function signIn(id: AgentId, way = '') {
  const p = PROGRAMS[id]
  if (!onPath(p.cmd)) return set(id, 'missing')
  const going = start(id, 'signing', p.cmd, [...p.login, ...(p.ways?.find(w => w.id === way)?.args ?? [])], 600), child = at.get(id)
  // It ends by itself after signing in. If it ever does not, or if you signed in somewhere else meanwhile, this notices.
  const watch = async () => { while (child && at.get(id) === child) { await sleep(WATCH); if (at.get(id) === child && (await ask(id))[0] === 'in') { await sleep(1500); if (at.get(id) === child) quit(child) } } }
  void watch()
  const r = await going
  if (!r) return
  if (accounts[id].state === 'in' || (accounts[id].state === 'unknown' && r.code === 0)) return hooks.signedIn(id)
  set(id, 'out', '', /address already in use|only one usage of each socket|EADDRINUSE|port \d+ is/i.test(r.out) ? 'Another sign-in is still open. Try again in a moment' : 'That did not work. Try again')
}
export async function signOut(id: AgentId) {
  const p = PROGRAMS[id], r = await start(id, 'leaving', p.cmd, p.logout, 30)
  if (r && accounts[id].state === 'in') set(id, 'in', '', 'Signing out did not work')
}
/** Runs the company's own installer. It is read completely before it runs, so a lost connection cannot leave half of it. */
export async function install(id: AgentId) {
  const [url, shell, windows] = PROGRAMS[id].installer
  const [cmd, args]: [string, string[]] = WIN
    ? [`${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; $s=Invoke-RestMethod -UseBasicParsing -TimeoutSec 60 $env:OPENDIVE_URL; if(!$s){exit 1}; try { & ([scriptblock]::Create($s)) } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }"]]
    : ['/bin/bash', ['-c', 's=$(curl -fsSL --proto =https --max-time 60 "$1") && [ -n "$s" ] && exec "$2" -c "$s"', 'install', url, shell]]
  const r = await start(id, 'installing', cmd, args, 900, { CODEX_NON_INTERACTIVE: '1', NO_COLOR: '1', ...(WIN ? { OPENDIVE_URL: windows } : {}) })
  if (!r || accounts[id].state !== 'missing') return
  const last = r.out.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').split('\n').map(l => l.trim()).filter(Boolean).at(-1) ?? ''
  set(id, 'missing', '', r.code === 0 || !last ? 'That did not work. Try again' : `That did not work: ${clip(last, 120)}`)
}
/** Gives up on signing in or installing. */
export function cancel(id: AgentId) {
  const child = at.get(id)
  if (!child) return
  at.delete(id); quit(child)
  set(id, accounts[id].state === 'installing' ? 'missing' : 'out')
  void check(id)
}
export function shutdown() { for (const child of at.values()) quit(child); at.clear() }
