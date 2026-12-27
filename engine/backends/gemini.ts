import type { ChildProcess } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { files, put } from '../pictures.ts'
import { cleanEnv, DATA, end, launch, onPath, PC, readLines, UserError } from '../util.ts'
import { bare, withUnheard, type Backend, type Host, type Options } from './types.ts'

const DIR = join(DATA, 'gemini'), OPEN = join(DIR, 'open')
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
/** Only the screen tools may run, and it may open the pictures of the screen, see pictures.ts. Everything else of its own is switched off by the agent file, and refused here as well. Files anywhere else are refused because nobody has allowed them, and nobody is there to ask.
 * "agentMode" has to be here: without it the program decides by itself. And whoever has opened all their files to it for their own work has not opened them to us. */
const SETTINGS = {
  agentMode: '', toolPermission: 'request-review', allowNonWorkspaceAccess: false, trustedWorkspaces: [DIR],
  permissions: { allow: ['mcp(mac/*)', 'read_file(screen/*)'], deny: ['command(*)', 'unsandboxed(*)', `read_file(${join(DIR, '.agents')})`, `read_file(${OPEN})`, 'write_file(*)', 'read_url(*)', 'execute_url(*)'] },
}
const UNKNOWN = /model selection|not recognized as a known model|model.*not (available|found)/i
const MORE = `

Your tools here
- look, do, find and draw are called mcp_mac_look, mcp_mac_do, mcp_mac_find and mcp_mac_draw. Besides them there is only read_file, and only for pictures of the screen.
- A task, and every answer of look and do, tells you in which file the picture of the screen is.
- Positions are never pixels here. x goes from 0 at the left edge of the screen to 1000 at the right one, and y from 0 at the top to 1000 at the bottom: in the lists, in your steps and in areas.
- The names of controls and texts come with a task and every answer, and often they are enough: then act at once, without opening the picture.
- Open the latest picture with read_file whenever the names are not enough: what you need is not among them, something has only a shape or a colour, a step did not do what you expected, or you are about to say what is or is not on the screen. Never say that you cannot see the screen.`

/** Its program connects, signs in and loads its tools only when the first message comes, and that takes most of ten seconds. So it gets one as soon as it is open, and is ready when you say something. */
const READY = 'The app has just started and there is no task yet. Use no tool and answer only "-".'

/** It keeps every conversation with all its pictures. A process of its own deletes that once the conversation is over, even if this app ends first. */
function tidy(ids: string[]) {
  if (ids.length) launch(process.execPath, [join(import.meta.dirname, `gemini-tidy${extname(import.meta.filename)}`), ...ids], { cwd: DATA, env: { ...process.env, OPENDIVE_DATA: DATA }, detached: true, stdio: 'ignore' }).unref()
}

/** Drives the user's own Antigravity CLI, Google's program for Gemini, over its stream-json protocol. */
export function startGemini(host: Host, o: Options): Backend {
  if (!onPath('agy')) throw new UserError('Gemini needs Google\'s Antigravity CLI.')
  mkdirSync(join(DIR, '.agents/agents'), { recursive: true, mode: 0o700 }); mkdirSync(OPEN, { recursive: true })
  // An agent made only of our rules and our tools: without its usual instructions and tools for coding.
  writeFileSync(join(DIR, '.agents/agents/mac.md'), `---\nname: mac\ndescription: Uses this ${PC} for the user.\nexcludeDefaultComponents: true\nmainAgent: true\nsubagent: false\ntools: [read_file]\n---\n\n${o.rules}${MORE}\n`, { mode: 0o600 })
  writeFileSync(join(DIR, '.agents/mcp_config.json'), JSON.stringify({ mcpServers: { mac: { serverUrl: o.mcp.url, timeoutSeconds: 600, tools: Object.fromEntries(['look', 'do', 'find', 'draw'].map(t => [t, { eager: true }])) } } }), { mode: 0o600 })
  tidy(readdirSync(OPEN).filter(f => UUID.test(f)))
  const forget = files()

  let child: ChildProcess | null = null, conversation = '', model = o.model, errors = '', gone = false
  /** A turn is going on, and whether it was heard, stopped, or has to be said again. */
  let active = false, heard = false, stopping = false, again = ''
  /** It is still answering READY. What you say meanwhile comes right after that. */
  let early = false, afresh = false
  let sent = '', noted = '', unheard = '', last = ''
  const texts = new Map<number, string>()
  /** Resolves when the process that was stopped has ended. */
  let ended = Promise.resolve()

  function open() {
    const c = child = launch('agy', ['--input-format', 'stream-json', '--output-format', 'stream-json', '--agent', 'mac', '--no-server', '--disable-slash-commands', '--settings', JSON.stringify(SETTINGS),
      ...(model ? ['--model', model] : []), ...(conversation ? ['--conversation', conversation] : [])], { cwd: DIR, env: cleanEnv() })
    errors = ''; stopping = false
    c.stderr!.on('data', d => { errors = (errors + d).slice(-2000) })
    c.stdin!.on('error', () => {})
    readLines(c.stdout!, line => { if (!gone) { let m: any; try { m = JSON.parse(line) } catch { return } news(m) } })
    ended = new Promise(ok => {
      const closed = (why: string) => { ok(); if (child === c) child = null; over(why) }
      c.on('error', e => closed(`Gemini could not be started: ${e.message}`))
      c.on('close', code => closed(errors.trim().split('\n').at(-1) || `Gemini ended unexpectedly (${code}).`))
    })
    early = !conversation && !again
    if (early) write(READY)
  }
  const write = (content: string) => { child!.stdin!.write(`${JSON.stringify({ event: 'user', message: { content } })}\n`) }
  /** `note` is only about this message, so it does not come along when the text is told again later. */
  const say = (text: string, note = '') => { sent = text; noted = note; active = true; heard = false; last = ''; texts.clear(); write(text + note) }
  function stopped() { active = false; again = ''; if (!heard) unheard = bare(sent); host.end({ ok: false, text: '', interrupted: true }) }
  function over(why: string) {
    if (gone) return tidy(conversation ? [conversation] : [])
    if (stopping) { if (active) stopped(); return open() }
    if (again) { const text = again; open(); again = ''; return say(text, noted) }
    if (afresh) { afresh = false; return open() }
    gone = true
    forget(); tidy(conversation ? [conversation] : [])
    host.exit(why)
  }
  function news(m: any) {
    if (m.event === 'init' && UUID.test(m.conversation_id ?? '')) { conversation = m.conversation_id; writeFileSync(join(OPEN, conversation), '') }
    if (early) {
      if (m.event !== 'result') return
      early = false
      // What else is wrong shows with the first task.
      if (model && UNKNOWN.test(m.result?.error ?? '')) { model = ''; if (active) again = sent; else afresh = true; child?.stdin?.end() }
      return
    }
    // Another one takes its place, and what was said goes to that one.
    if (again || afresh) return
    if (m.event === 'step_update') {
      const s = m.step_update
      if (s.step_type === 'user_input') heard = true
      if (s.step_type === 'tool' && s.state === 'ACTIVE' && !stopping) { last = ''; host.doing(s.tool_name === 'read_file' ? 'look' : String(s.tool_name).replace('mcp_mac_', ''), s.tool_info?.parameters) }
      if (s.step_type === 'agent_response') {
        const text = (texts.get(s.step_index) ?? '') + (s.text_delta ?? '')
        texts.set(s.step_index, text)
        if (s.text_delta && s.state !== 'DONE' && !stopping) host.delta(String(s.step_index), s.text_delta)
        if (s.state === 'DONE' && text.trim()) { last = text.trim(); if (!stopping) host.text(String(s.step_index), last) }
        const u = s.usage
        if (u) host.used((u.input_tokens ?? 0) + (u.cache_read_tokens ?? 0) + (u.output_tokens ?? 0))
      }
    }
    if (m.event === 'result' && active) {
      const r = m.result
      if (stopping) return stopped()
      if (r.status === 'SUCCESS') { active = false; return host.end({ ok: true, text: last || String(r.response ?? '').trim() }) }
      // Not every account has every model. Without a name it takes the usual one of the account.
      if (model && UNKNOWN.test(r.error ?? '')) { model = ''; again = sent; child?.stdin?.end(); return }
      active = false
      host.end({ ok: false, text: '', error: r.error || 'Gemini could not finish this.' })
    }
  }
  open()

  return {
    async send(text, image) {
      // After a stop its process ends and a new one goes on with the same conversation.
      if (stopping) await ended
      if (gone) return
      if (!child) open()
      const all = withUnheard(unheard, text)
      unheard = ''
      say(all, image ? `\n\n(The picture of it: ${put(image)})` : '')
    },
    // It has no message for "stop", but it ends cleanly on this signal, together with the step it is doing. On Windows it ends at once, and goes on with the same conversation.
    async interrupt() { if (!active || stopping) return; stopping = true; child?.kill('SIGINT') },
    stop() { if (gone) return; gone = true; forget(); if (child) end(child); else tidy(conversation ? [conversation] : []) },
  }
}
