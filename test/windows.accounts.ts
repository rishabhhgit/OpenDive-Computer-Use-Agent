import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Installs the three companies' own programs the way the app does it, and starts each as it does for a task. Nobody is signed in, so no AI is asked.
// It downloads a lot and leaves the programs there. So it runs only when you start it by hand on GitHub: Actions > Windows > Run workflow.
if (process.platform !== 'win32' || !process.env.CI) { console.log('Only on the Windows of GitHub.'); process.exit(0) }
process.env.OPENDIVE_DATA = mkdtempSync(join(tmpdir(), 'opendive-accounts-'))
const { IDS, install, list, PROGRAMS } = await import('../engine/accounts.ts'), { cleanEnv, launch, onPath, sleep } = await import('../engine/util.ts'), { serve } = await import('../engine/tools.ts')
const starts = { claude: (await import('../engine/backends/claude.ts')).startClaude, codex: (await import('../engine/backends/codex.ts')).startCodex, gemini: (await import('../engine/backends/gemini.ts')).startGemini }

/** Between the program and our tools, to see whether it asks for them. */
const tools = await serve(), asked: string[] = []
const between = createServer((q, r) => {
  let body = ''
  q.on('data', d => { body += d }).on('end', async () => {
    try { asked.push(JSON.parse(body).method) } catch { asked.push(q.method!) }
    const a = await fetch(tools, { method: q.method, headers: { 'content-type': 'application/json' }, body: q.method === 'POST' ? body : undefined })
    r.writeHead(a.status, { 'content-type': 'application/json' }).end(await a.text())
  })
})
await new Promise<void>(ok => between.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${(between.address() as { port: number }).port}/`, file = join(process.env.OPENDIVE_DATA, 'mcp.json')
writeFileSync(file, JSON.stringify({ mcpServers: { mac: { type: 'http', url, timeout: 100_000 } } }))

const wrong: string[] = []
for (const id of IDS) {
  const p = PROGRAMS[id], from = Date.now()
  try {
    assert.ok(!onPath(p.cmd), 'it is there already')
    await install(id)
    const a = list().find(a => a.id === id)!
    console.log(`${p.program}: ${a.state} after ${Math.round((Date.now() - from) / 1000)} s. ${a.detail}`)
    assert.ok(onPath(p.cmd), 'the app does not find it'); assert.equal(a.state, 'out', 'the app does not understand that nobody is signed in')
    const c = launch(p.cmd, ['--version'], { env: cleanEnv() }); let out = ''
    c.stdout.on('data', d => { out += d }); await new Promise(ok => c.on('close', ok)); console.log('  version', out.trim())
    // It has to take the options of the app, find the tools, and say in the end that nobody is signed in.
    asked.length = 0
    const said: string[] = [], note = (what: string) => (...x: unknown[]) => { said.push(`${what} ${x.map(v => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ').slice(0, 300)}`) }
    const b = starts[id]({ doing: note('doing'), ahead() {}, text: note('text'), delta() {}, used() {}, retrying: note('retrying'), end: note('end'), exit: note('exit') }, { model: '', effort: 'low', rules: 'Say hello.', mcp: { url, file }, ...(id === 'claude' ? { model: 'sonnet' } : {}) })
    await b.send('hello').catch(e => { said.push(`send ${e.message}`) })
    for (const end = Date.now() + 40_000; Date.now() < end && !said.some(s => /^(end|exit|send)/.test(s)); await sleep(200));
    b.stop(); console.log('  tools asked for:', asked.join(', ') || 'none'); console.log(`  ${said.join('\n  ') || 'said nothing'}`)
    // Google's program asks for a sign-in before it does anything else. Then it is enough that it has taken the options and not ended.
    if (id !== 'gemini' || asked.length) assert.ok(asked.includes('tools/list'), 'it did not ask for the tools'); else assert.deepEqual(said, [], 'it ended')
  } catch (e) { wrong.push(`${p.program}: ${e instanceof Error ? e.message : e}`) }
}
console.log(wrong.length ? `\nWrong:\n${wrong.join('\n')}` : '\nAll three are fine.'); process.exit(wrong.length ? 1 : 0)
