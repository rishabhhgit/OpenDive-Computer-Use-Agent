import { cleanEnv, DATA, end, launch, onPath, readLines, UserError } from '../util.ts'
import type { Backend, Host, Options } from './types.ts'

/** The steps in a call of "do" that is still being written. Only whole ones. */
export function whole(json: string): unknown[] {
  const start = /(?<!\\)"steps"\s*:\s*\[/.exec(json), out: unknown[] = []
  if (!start) return out
  let deep = 0, from = 0, quoted = false
  for (let i = start.index + start[0].length; i < json.length; i++) {
    const c = json[i]
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue }
    if (c === '"') quoted = true
    else if (c === '{' || c === '[') { if (!deep++) from = i }
    else if (c === '}' || c === ']') { if (!deep) break; if (!--deep) try { out.push(JSON.parse(json.slice(from, i + 1))) } catch { return out } }
  }
  return out
}

/** Drives the user's own `claude` over its stream-json protocol. One process stays open for the whole conversation. */
export function startClaude(host: Host, o: Options): Backend {
  if (!onPath('claude')) throw new UserError('Claude needs Claude Code from Anthropic.')
  const child = launch('claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--model', o.model, '--effort', o.effort, '--system-prompt', o.rules,
    // Only the screen tools: no commands, no files, nothing from other setups.
    '--tools', '', '--mcp-config', o.mcp.file, '--strict-mcp-config', '--allowedTools', 'mcp__mac', '--permission-mode', 'dontAsk', '--disable-slash-commands',
    // Otherwise Claude Code would keep the conversation and every screenshot on disk.
    '--no-session-persistence',
    // Hooks are made for coding and would run at every click.
    '--settings', '{"disableAllHooks":true}'],
  // Without the first, each task would begin with looking up tools. The second keeps very long tasks quick, and the third does not leave you waiting for minutes without a connection.
  { cwd: DATA, env: cleanEnv({ ENABLE_TOOL_SEARCH: 'false', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '160000', CLAUDE_CODE_MAX_RETRIES: '5' }) })
  const send = (m: unknown) => { if (child.stdin.writable) child.stdin.write(`${JSON.stringify(m)}\n`) }
  let errors = '', last = '', id = '', interrupted = false, gone = false, seq = 0
  const blocks = new Map<string, number>()
  /** The call that is being written. */
  let call: { key: string; json: string; steps: number } | null = null

  readLines(child.stdout, line => {
    let m: any
    try { m = JSON.parse(line) } catch { return }
    // Everything it may do is allowed above, so any other request is a no.
    if (m.type === 'control_request') return send({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { behavior: 'deny', message: 'Not available.' } } })
    if (m.parent_tool_use_id) return
    // One hiccup is not worth a message.
    if (m.type === 'system' && m.subtype === 'api_retry' && m.attempt > 1) return host.retrying(m.error_status == null)
    if (m.type === 'stream_event') {
      const e = m.event
      if (e.type === 'message_start') { id = e.message.id; call = null }
      if (e.type === 'content_block_start') call = e.content_block.type === 'tool_use' && e.content_block.name === 'mcp__mac__do' ? { key: e.content_block.id, json: '', steps: 0 } : null
      if (e.type === 'content_block_delta' && e.delta.type === 'input_json_delta' && call && !interrupted) {
        call.json += e.delta.partial_json
        const steps = e.delta.partial_json.includes('}') ? whole(call.json) : []
        if (steps.length > call.steps) { call.steps = steps.length; host.ahead(call.key, steps) }
      }
      if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') host.delta(`${id}:${e.index}`, e.delta.text)
    } else if (m.type === 'assistant') {
      for (const b of m.message.content ?? []) {
        const n = blocks.get(m.message.id) ?? 0
        blocks.set(m.message.id, n + 1)
        if (b.type === 'text' && b.text.trim()) { last = b.text; host.text(`${m.message.id}:${n}`, b.text) }
        // What it wrote before a step is not its answer.
        if (b.type === 'tool_use') { last = ''; host.doing(String(b.name).replace('mcp__mac__', ''), b.input) }
      }
      const u = m.message.usage
      if (u && m.message.model !== '<synthetic>') host.used((u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0))
    } else if (m.type === 'result') {
      const stopped = interrupted, text = m.result || last
      interrupted = false; last = ''; blocks.clear()
      host.end({ ok: !m.is_error, text: m.is_error ? '' : text, interrupted: stopped, error: m.is_error ? m.result || m.errors?.join('\n') || m.subtype : undefined })
    }
  })
  child.stderr.on('data', d => { errors = (errors + d).slice(-2000) })
  child.stdin.on('error', () => {})
  const exit = (why: string) => { if (!gone) { gone = true; host.exit(why) } }
  child.on('error', e => exit(`Claude could not be started: ${e.message}`))
  child.on('close', code => exit(errors.trim() || `Claude ended unexpectedly (${code}).`))
  send({ type: 'control_request', request_id: 'init', request: { subtype: 'initialize' } })

  return {
    async send(text, image) {
      interrupted = false
      send({ type: 'user', message: { role: 'user', content: image ? [{ type: 'text', text }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }] : text } })
    },
    async interrupt() { interrupted = true; send({ type: 'control_request', request_id: `int-${++seq}`, request: { subtype: 'interrupt' } }) },
    stop() { gone = true; end(child) },
  }
}
