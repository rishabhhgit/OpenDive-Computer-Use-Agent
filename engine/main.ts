import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as accounts from './accounts.ts'
import { shutdown } from './agent.ts'
import * as ears from './ears.ts'
import { listen } from './panel.ts'
import { run } from './session.ts'
import { serve } from './tools.ts'
import * as update from './update.ts'
import { DATA } from './util.ts'

// The thinking part of the app: it takes what you say, talks to Claude, ChatGPT or Gemini, and decides what may happen on the screen.
// The app starts it and it ends with the app.
const url = await serve(), file = join(DATA, 'tools.json')
writeFileSync(file, JSON.stringify({ mcpServers: { mac: { type: 'http', url, timeout: 100_000 } } }), { mode: 0o600 })
const event = run({ url, file })
let ending = false
function end() {
  if (ending) return
  ending = true
  shutdown(); accounts.shutdown(); update.shutdown(); ears.shutdown()
  // Leaves the model's program a moment to end by itself.
  setTimeout(() => process.exit(0), 300)
}
listen((name, d) => name === 'update' ? update.event(String(d.do)) : name === 'ears' ? ears.event(d) : event(name, d), end)
update.begin()
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, end)
process.on('uncaughtException', e => console.error(e)); process.on('unhandledRejection', e => console.error(e))
