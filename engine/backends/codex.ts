import { cleanEnv, DATA, end, errText, launch, onPath, readLines, UserError } from '../util.ts'
import { bare, withUnheard, type Backend, type Host, type Options } from './types.ts'

/** Codex has many other ways to do things. All of them are off, so that everything happens on the screen. */
const OFF = ['shell_tool', 'unified_exec', 'apps', 'plugins', 'browser_use', 'browser_use_external', 'in_app_browser', 'computer_use', 'image_generation', 'multi_agent', 'goals']

/** Drives the user's own `codex app-server`, which speaks JSON-RPC over stdio. */
export function startCodex(host: Host, o: Options): Backend {
  if (!onPath('codex')) throw new UserError('ChatGPT needs Codex from OpenAI.')
  const child = launch('codex', ['app-server'], { cwd: DATA, env: cleanEnv() })
  let seq = 0, gone = false, errors = '', thread = '', turn = '', ended = '', last = '', problem = ''
  /** A message is on its way, but Codex has not named its turn yet. A stop then waits for that name. */
  let sending = false, cancelled = false
  /** What was said in a turn that was stopped before Codex heard it. */
  let unheard = ''
  const pending = new Map<number, { ok(v: any): void; fail(e: Error): void }>()
  const write = (m: unknown) => { if (child.stdin.writable) child.stdin.write(`${JSON.stringify(m)}\n`) }
  const call = (method: string, params: unknown) => new Promise<any>((ok, fail) => { const id = ++seq; pending.set(id, { ok, fail }); write({ id, method, params }) })
  const stopTurn = () => void call('turn/interrupt', { threadId: thread, turnId: turn }).catch(() => {})
  const began = (id: string) => { turn = id; if (cancelled) { cancelled = false; stopTurn() } }

  function news(method: string, p: any) {
    if (p?.threadId && thread && p.threadId !== thread) return
    if (method === 'turn/started') began(p.turn.id)
    if (method === 'item/started' && p.item.type === 'mcpToolCall') { last = ''; host.doing(p.item.tool, p.item.arguments) }
    if (method === 'item/completed' && p.item.type === 'agentMessage' && p.item.text) { last = p.item.text; host.text(p.item.id, last) }
    if (method === 'item/agentMessage/delta') host.delta(p.itemId, p.delta)
    if (method === 'thread/tokenUsage/updated') host.used(p.tokenUsage.last.totalTokens)
    if (method === 'error') { if (p.willRetry) host.retrying(!p.error?.codexErrorInfo?.httpConnectionFailed?.httpStatusCode); else problem = p.error.message }
    if (method === 'turn/completed') {
      ended = p.turn.id
      const { status, error } = p.turn, text = last, why = error?.message ?? problem
      turn = last = problem = ''
      host.end({ ok: status === 'completed', text: status === 'completed' ? text : '', interrupted: status === 'interrupted', error: status === 'failed' ? why || 'Codex could not finish this.' : undefined })
    }
  }
  readLines(child.stdout, line => {
    let m: any
    try { m = JSON.parse(line) } catch { return }
    if (m.method && m.id != null) {
      // Its use of the screen tools is allowed; everything else is a no.
      if (m.method === 'mcpServer/elicitation/request') return write({ id: m.id, result: { action: m.params?.serverName === 'mac' ? 'accept' : 'decline', content: m.params?.serverName === 'mac' ? {} : null, _meta: null } })
      if (/requestApproval$/.test(m.method)) return write({ id: m.id, result: m.method.includes('permissions') ? { permissions: {}, scope: 'turn' } : { decision: 'decline' } })
      if (m.method === 'item/tool/requestUserInput') return write({ id: m.id, result: { answers: {} } })
      return write({ id: m.id, error: { code: -32601, message: 'Not available' } })
    }
    if (m.method) return news(m.method, m.params)
    const p = pending.get(m.id)
    pending.delete(m.id)
    if (m.error) p?.fail(new Error(m.error.message)); else p?.ok(m.result)
  })
  const exit = (why: string) => { if (gone) return; gone = true; for (const p of pending.values()) p.fail(new Error(why)); host.exit(why) }
  child.stderr.on('data', d => { errors = (errors + d).slice(-2000) })
  child.stdin.on('error', () => {})
  child.on('error', e => exit(`Codex could not be started: ${e.message}`))
  child.on('close', code => exit(errors.trim() || `Codex ended unexpectedly (${code}).`))

  const ready = (async () => {
    await call('initialize', { clientInfo: { name: 'opendive', title: 'OpenDive', version: '1.0.0' }, capabilities: { experimentalApi: true } })
    write({ method: 'initialized' })
    // Tool servers from the user's own setup are for coding. Here there is only the screen.
    const own = Object.keys((await call('config/read', { cwd: DATA }).catch(() => null))?.config?.mcp_servers ?? {}).filter(k => k !== 'mac')
    const r = await call('thread/start', {
      cwd: DATA, approvalPolicy: 'never', sandbox: 'read-only', model: o.model || undefined, developerInstructions: o.rules,
      // Keeps the conversation and the screenshots out of its history on disk.
      ephemeral: true,
      config: { mcp_servers: { ...Object.fromEntries(own.map(k => [k, { enabled: false }])), mac: { url: o.mcp.url, default_tools_approval_mode: 'approve', tool_timeout_sec: 120 } }, ...Object.fromEntries(OFF.map(k => [`features.${k}`, false])), web_search: 'disabled', model_reasoning_effort: o.effort },
    })
    thread = r.thread.id
  })()
  ready.catch(() => {})

  return {
    async send(text, image) {
      sending = true; cancelled = false; turn = ''
      text = withUnheard(unheard, text)
      try {
        await ready
        if (cancelled) { cancelled = false; unheard = bare(text); return host.end({ ok: false, text: '', interrupted: true }) }
        const r = await call('turn/start', { threadId: thread, input: [{ type: 'text', text, text_elements: [] }, ...(image ? [{ type: 'image', url: `data:image/jpeg;base64,${image}` }] : [])] })
        unheard = ''
        // A quick turn can be over before this reply is read.
        if (!turn && r.turn?.status === 'inProgress' && r.turn.id !== ended) began(r.turn.id)
      } catch (e) { throw new Error(errText(e)) } finally { sending = false }
    },
    // The end of the turn is what counts. Waiting for this reply would hang if Codex is stuck.
    async interrupt() { if (turn) stopTurn(); else if (sending) cancelled = true },
    stop() { gone = true; end(child) },
  }
}
