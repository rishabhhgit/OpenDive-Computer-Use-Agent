import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import * as computer from './computer.ts'
import { KINDS } from './files.ts'
import { forGemini, put } from './pictures.ts'
import { settings } from './settings.ts'
import { CMD, errText, PC, UserError, WIN } from './util.ts'

const str = (description: string) => ({ type: 'string', description }), num = (description: string) => ({ type: 'number', description })
/** For a control that is not in the latest look yet. */
const named = { name: str('Instead of control or x,y: the name of a control that only appears after an earlier step of this call, such as "Reply" or "Send"'), beside: str('With name, if several have it: words that stand next to the right one, such as the name in its row') }
const at = { control: num('Number of a control from the latest look. Better than a position'), x: num('Pixels from the left of the latest screenshot'), y: num('Pixels from the top') }
const only = (properties: object, required: string[] = []) => ({ type: 'object', additionalProperties: false, required, properties })

const TOOLS: Record<string, { description: string; inputSchema: object; run(i: any, gone: AbortSignal): Promise<computer.Shot> }> = {
  look: {
    description: `See the main screen of the user's ${PC} now, with the controls of the front window. With an area, see that part enlarged, to read small text.`,
    inputSchema: only({ area: { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4, description: 'Optional: [left, top, right, bottom] in the latest screenshot' } }),
    run: computer.look,
  },
  do: {
    description: `Do one or more steps on the user's ${PC}, in order, then see the result. Send everything you are sure of in one call.`,
    inputSchema: only({ steps: { type: 'array', minItems: 1, maxItems: 20, items: only({
      do: { type: 'string', enum: ['open', 'close', 'click', 'type', 'key', 'scroll', 'drag', 'hover', 'wait'], description: 'open: app, url or file. A url opens in a tab of its own. A file or folder is found by its name, wherever it is, and opened at once. close: quit the app of that name, with all its windows. click: control, x,y or name. type: text into the focused field. key: a key or shortcut. scroll: at control or x,y, by an amount or until a text can be seen. drag: from control or x,y to to_x,to_y, or along a path. hover: point at control or x,y without clicking. wait: seconds, only for something slow such as a download. Every other step already waits until the screen is still' },
      app: str(`App to open, for example "${WIN ? 'Edge' : 'Safari'}"`), url: str('Web address to open, in the usual browser unless app is given'), file: str(`open: a file or folder on this ${PC}, by words of its name as the user says it, or by its number from find. Correct obvious mishearings, and give several spellings with | between them if you are not sure, for example "resume|cv". With app it opens in that app, and with "${WIN ? 'File Explorer' : 'Finder'}" it is shown in its folder`), kind: { type: 'string', enum: [...KINDS], description: 'With file, if the user says what it is' }, where: str('With file, if the user says where it is: desktop, documents, downloads, pictures, videos, music, or the name of a folder'), ...at, ...named,
      button: { type: 'string', enum: ['left', 'right'] }, count: num('2 for a double click'), hold: str(`Keys held during a click, for example "${CMD}" or "shift"`),
      text: str('Text to type. \\n presses Return. Never passwords'), key: str(`For example "return", "${CMD}+s", "shift+tab"`),
      direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] }, amount: num('Lines to scroll, 1 to 60'), until: str('scroll: go on until this text can be seen, for example a name in a long list. Much quicker than scrolling and looking'), to_x: num('Where to release'), to_y: num('Where to release'),
      path: { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, description: 'For drawing by hand: the points [x, y] of one stroke, 2 to 200, drawn as a smooth curve without lifting the pen' },
      seconds: num('wait: 0.1 to 10. key: how long to hold it, up to 5, for games'),
      review: str('Only for steps that are hard to undo or visible to others. A short question such as "Send this email to Asha?". The user can cancel for a few seconds before the step happens'),
    }, ['do']) } }, ['steps']),
    run: computer.act,
  },
  find: {
    description: `Find files and folders on the user's ${PC} by words of their name, by kind or by place. Use it when the user wants to know what there is or where something is, or describes a file without its name. To open one whose name you know, use do with open and file at once. The answer is a list, the best or newest first.`,
    inputSchema: only({ name: str('Words of the name as the user says it. Several spellings with | between them. Leave it out for everything of a kind or in a place'), kind: { type: 'string', enum: [...KINDS] }, where: str('desktop, documents, downloads, pictures, videos, music, or the name of a folder') }),
    run: computer.find,
  },
  draw: {
    description: 'Draw on top of the user\'s screen to show where something is or explain it. Drawings stay until cleared. It does not draw inside apps; use do with drag for that.',
    inputSchema: only({ clear: { type: 'boolean', description: 'Remove earlier drawings first' }, shapes: { type: 'array', maxItems: 20, items: only({
      kind: { type: 'string', enum: ['circle', 'box', 'arrow', 'line', 'note'] }, ...at, x2: num('Opposite corner, or where an arrow points'), y2: num('Opposite corner, or where an arrow points'), text: str('Words next to it'), color: { type: 'string', enum: ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'white', 'cyan'] },
    }, ['kind']) } }),
    run: computer.draw,
  },
}

/** With complete access nothing is shown to the user before it happens, so there is nothing to write for that. */
function unasked<T extends object>(t: T): T { const all = structuredClone(t) as any; delete all.inputSchema?.properties?.steps?.items?.properties?.review; return all }

/** Offers the tools to the model's own program, as a small MCP server that only this computer can reach. The address contains a secret that only that program is told. */
export async function serve(): Promise<string> {
  const path = `/${randomBytes(24).toString('hex')}`
  const server = createServer((req, res) => {
    const reply = (status: number, data?: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)) }
    // Web pages always send an Origin.
    if (req.url !== path || req.headers.origin) return reply(404)
    if (req.method !== 'POST') return reply(405)
    let body = ''
    req.setEncoding('utf8')
    req.on('data', d => { body += d; if (body.length > 2e6) req.destroy() })
    req.on('end', async () => {
      let m: any
      try { m = JSON.parse(body) } catch { return reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }) }
      if (m.id == null) return reply(202)
      const ok = (result: unknown) => reply(200, { jsonrpc: '2.0', id: m.id, result })
      if (m.method === 'initialize') return ok({ protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mac', version: '1.0.0' } })
      if (m.method === 'ping') return ok({})
      if (m.method === 'tools/list') {
        const all = JSON.stringify(Object.entries(TOOLS).map(([name, { run: _, ...t }]) => ({ name, ...(settings.access === 'full' ? unasked(t) : t) })))
        // See view() in computer.ts.
        return ok({ tools: JSON.parse(forGemini() ? all.replaceAll('Pixels from the left of the latest screenshot', '0 to 1000, from the left edge of the screen to the right one').replaceAll('Pixels from the top', '0 to 1000, from the top of the screen to the bottom').replaceAll('in the latest screenshot', 'from 0 to 1000 of the whole screen') : all) })
      }
      if (m.method !== 'tools/call') return reply(200, { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } })
      // An agent that was interrupted or gave up closes the request. Its steps must not go on unseen.
      const gone = new AbortController()
      res.on('close', () => { if (!res.writableFinished) gone.abort() })
      try {
        const t = Object.hasOwn(TOOLS, m.params?.name) ? TOOLS[m.params.name] : undefined
        if (!t) throw new UserError(`There is no tool called ${m.params?.name}.`)
        const s = await t.run(m.params.arguments ?? {}, gone.signal)
        const file = put(s.image ?? '')
        ok({ content: [...(s.said ? [{ type: 'text', text: s.said }] : []), { type: 'text', text: file ? `${s.note}\nThe picture of it: ${file}` : s.note }, ...(s.image && !file ? [{ type: 'image', data: s.image, mimeType: 'image/jpeg' }] : [])] })
      } catch (e) { ok({ content: [{ type: 'text', text: errText(e) }], isError: true }) }
    })
  })
  // Waiting for the user may take longer than Node allows by default.
  server.requestTimeout = 0
  await new Promise<void>((ok, no) => { server.on('error', no); server.listen(0, '127.0.0.1', ok) })
  return `http://127.0.0.1:${(server.address() as { port: number }).port}${path}`
}
