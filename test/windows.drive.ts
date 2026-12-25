import { spawn, spawnSync } from 'node:child_process'

/** Uses the settings of the installed app on a real Windows, for the tests of its updates. */
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
export async function until<T>(f: () => T | Promise<T>, what: string, ms: number): Promise<NonNullable<T>> { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { const v = await f(); if (v) return v as NonNullable<T> } throw new Error(`Waited too long for ${what}`) }
export const ask = (what: string) => (spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', what], { encoding: 'utf8', timeout: 20_000, env: { ...process.env, PSModulePath: undefined } }).stdout ?? '').trim()
/** The numbers of the running parts of the app. */
export const running = () => ask('Get-Process OpenDive -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }').split(/\s+/).filter(Boolean).map(Number)
export const stop = () => { ask('Stop-Process -Name OpenDive, opendive-hands -Force -ErrorAction SilentlyContinue') }

/** Opens the app and its settings. `press` presses whatever has exactly these words on it, `text` is what the page says. */
export async function settings(app: string, port: number) {
  spawn(app, [`--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' }).unref()
  const url = await until(async () => { try { return ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as any[]).find(p => p.url.includes('desk.html'))?.webSocketDebuggerUrl as string } catch { return '' } }, 'the window', 60_000)
  const ws = new WebSocket(url), waits = new Map<number, (v: any) => void>(); let seq = 0
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no }); ws.onmessage = e => { const m = JSON.parse(String(e.data)); waits.get(m.id)?.(m.result?.result?.value) }
  const run = (what: string) => new Promise<any>(ok => { const id = ++seq; waits.set(id, ok); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: what, returnByValue: true } })); setTimeout(() => ok(undefined), 5000) })
  const press = (words: string): Promise<boolean> => run(`(() => { const e = [...document.querySelectorAll('button, [role=button], [role=tab]')].find(e => e.innerText.trim() === ${JSON.stringify(words)}); e?.click(); return !!e })()`)
  const text = async (): Promise<string> => await run('document.body.innerText.replace(/\\s+/g, " ")') ?? ''
  await until(() => press('Settings'), 'the settings', 30_000); await until(async () => /Version \d/.test(await text()), 'the row with the version', 15_000)
  return { press, text }
}
