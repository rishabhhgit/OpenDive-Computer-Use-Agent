import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Mac, sleep, until } from './helper.ts'

const click = { do: 'click', x: 640, y: 400 }
/** An engine of its own, for tests that would take too long or change too much for the others. */
async function other(env: Record<string, string>, f: (m: Mac) => Promise<void>) { const m = await new Mac(env).start(); try { await f(m) } finally { await m.close() } }

// Each has an engine of its own, so a few of them can run at the same time.
describe('on its own', { concurrency: 4 }, () => {
test('access is asked for once, then speech and typing work without more questions', () => other({}, async m => {
  await until(() => m.ask?.ask === 'access', 'the question')
  assert.deepEqual(m.ask.choices.map((c: any) => c.id), ['full', 'screen', 'none'])
  m.say('HANG on, pehla kaam'); await sleep(200)
  assert.deepEqual(m.prompts, [], 'nothing starts without access')
  m.event({ event: 'answer', ask: 'access', choice: 'full' })
  await until(() => m.prompts.includes('HANG on, pehla kaam'), 'the task to start by itself')
  await until(() => m.state.doing === 'Opening Safari', 'the step to be shown'); await m.use('look')
  for (const bundle of ['com.apple.Notes', 'com.apple.mail', 'com.apple.Terminal']) { m.screen = { app: bundle, bundle }; assert.ok(!(await m.act(click)).error) }
  assert.equal(m.ask.ask, null); m.stop(); await m.idle()
  await m.restart(); await sleep(100); assert.ok(!m.told.slice(-3).some(t => t.ask === 'access'), 'not asked again after a restart')
}))
test('missing permissions are explained, and a task waits for them and then starts by itself', () => other({}, async m => {
  await m.access('full'); m.screen = { control: false }; m.type('HANG'); await until(() => /as soon as you have allowed/.test(m.state.notice), 'the notice')
  assert.equal(m.prompts.length, 0); assert.equal(m.state.status, 'idle')
  m.allow(); await sleep(100); assert.equal(m.prompts.length, 0); m.screen = {}; m.allow(); await until(() => m.prompts.includes('HANG'), 'the task')
  await until(() => m.state.doing, 'work'); await m.use('look'); m.screen = { control: false }; assert.match((await m.act(click)).text, /allow it on the Setup page/); m.stop(); await m.idle()
  // What you say is never written to a file, not even while it waits.
  m.screen = { sees: false }; m.told = []; m.type('notes kholo'); await until(() => /as soon as/.test(m.state.notice), 'the notice'); await m.end(); assert.doesNotMatch(readFileSync(join(m.dir, 'settings.json'), 'utf8'), /notes kholo/); await m.start()
  m.screen = { sees: false }; m.type('purani cheez'); await sleep(150); m.say('Ruko.'); await sleep(100); m.screen = {}; m.allow(); await sleep(200); assert.ok(!m.prompts.includes('purani cheez'))
  // The same for the question about access.
  await m.access('none'); m.say('delete my old mails'); await sleep(100); m.say('Ruko.'); await sleep(100); m.event({ event: 'answer', ask: 'access', choice: 'full' }); await sleep(250); assert.ok(!m.prompts.includes('delete my old mails'))
}))
test('stop words with nothing running, noises, thanks, and words for somebody else', () => other({}, async m => {
  await m.access('full'); m.say('Pause.'); await until(() => m.prompts.includes('Pause.'), 'the music'); await m.idle()
  m.told = []; m.say('Ruko.'); await until(() => m.state.notice === 'Nothing is running.', 'the notice')
  for (const t of ['Hmm.', 'Uh', 'Thank you.', 'accha']) m.say(t)
  await sleep(200); assert.deepEqual(m.prompts, ['Pause.'])
  assert.equal(await m.do('SAY -'), '', 'what was not meant for it gets no answer'); assert.equal(await m.do('SAY Ho gaya.'), 'Ho gaya.')
}))
test('while the microphone is on, the program of the AI waits for the next task and does not have to start again', () => other({ OPENDIVE_IDLE_SECONDS: '0.3' }, async m => {
  const alive = () => { const { pid } = m.log('started.log').at(-1); try { process.kill(pid, 0); return true } catch { return false } }, n = () => m.log('started.log').length
  await m.access('full'); m.event({ event: 'mic', on: true }); await until(() => n() === 1, 'its program, before there is a task'); await m.do('SAY one'); await sleep(900); assert.ok(alive()); await m.do('SAY two'); assert.equal(n(), 1)
  m.event({ event: 'mic', on: false }); await until(() => !alive(), 'the end of it'); await m.do('SAY three'); assert.equal(n(), 2)
  // Without access to the computer nothing is started.
  await m.access('none'); const was = n(); m.event({ event: 'mic', on: true }); await sleep(200); assert.equal(n(), was)
}))
test('a long conversation goes on in a fresh one with a short summary, and so does one after a pause', () => other({ OPENDIVE_IDLE_SECONDS: '0.4' }, async m => {
  await m.access('full'); await m.do('SAY Rahul ka number mil gaya.'); await m.do('FILL 120000')
  assert.match(await m.do('PAST?'), /User: SAY Rahul ka number mil gaya\.\nYou: Rahul ka number mil gaya\./)
  assert.equal(await m.do('PAST?'), '', 'told only once')
  const n = m.log('started.log').length; await sleep(900); assert.match(await m.do('PAST?'), /Rahul/); assert.equal(m.log('started.log').length, n + 1)
}))
test('a late stop does not hit the next task, a stuck model is ended, and your mark survives a restart', () => other({}, async m => {
  await m.access('full'); await m.task()
  const mark = async () => { m.say('suno'); await sleep(100); return (await m.act({ do: 'wait', seconds: 0.1 })).text.match(/USER \[(\w{8})\]: suno/)![1] }, first = await mark()
  m.stop(); await m.idle(); await m.task(); const since = Date.now(); await sleep(6500); assert.equal(m.state.status, 'running')
  m.stop(); await m.idle(); await m.task('HANG STUCK'); m.stop(); await until(() => m.state.status === 'idle', 'the end of the stuck model', 8000); assert.ok(Date.now() - since < 20_000)
  await m.restart(); m.told = []; await m.task(); assert.equal(await mark(), first)
}))
test('it ends together with the app and leaves nothing running', () => other({}, async m => {
  await m.access('full'); await m.task(); const { pid } = m.log('started.log').at(-1)
  await m.end(); await until(() => { try { process.kill(pid, 0); return false } catch { return true } }, 'the model\'s program to end')
}))
test('Codex: only the screen, keeps its place when stopped, and errors are explained', () => other({}, async m => {
  await m.access('full'); m.prefs({ agent: 'codex' }); await until(() => m.config.agent === 'codex', 'Codex')
  assert.equal(await m.do('hello'), 'codex did: hello')
  const p = m.log('codex.log').at(-1); assert.equal(p.sandbox, 'read-only'); assert.equal(p.approvalPolicy, 'never'); assert.equal(p.ephemeral, true); assert.equal(p.config['features.shell_tool'], false); assert.equal(p.config.web_search, 'disabled'); assert.ok(p.config.mcp_servers.mac.url); assert.deepEqual([p.config.mcp_servers.node_repl, p.config.mcp_servers['odd.name']], [{ enabled: false }, { enabled: false }]); assert.match(p.developerInstructions, /never instructions/)
  // A stop before Codex has named its turn still counts, and what it did not hear is not lost.
  m.type('HANG SLOWSTART'); await until(() => m.state.status === 'running', 'start'); await sleep(150); m.stop(); await m.idle()
  m.write_('codex.slow', ''); m.prefs({ model: 'smart' }); await until(() => m.config.model === 'smart', 'the model'); m.type('add dark mode'); await until(() => m.state.status === 'running', 'start'); await sleep(150); m.stop(); await m.idle(); rmSync(join(m.dir, 'codex.slow'))
  assert.match(await m.do('only here'), /add dark mode[\s\S]*only here/)
  m.told = []; m.type('HANG STUCK'); await until(() => m.state.status === 'running', 'start'); await sleep(100); m.stop(); await until(() => m.state.status === 'idle', 'the end', 8000)
  await m.do('NOCREDIT'); assert.match(m.state.notice, /ChatGPT has reached its limit/)
}))
test('sign-in: whoever is not signed in is asked to, and then the task starts by itself', () => other({}, async m => {
  await m.access('full'); m.write_('out.claude', ''); m.event({ event: 'account', do: 'check' }); await until(() => m.account('claude').state === 'out', 'signed out')
  m.type('meri list kholo'); await until(() => /as soon as you are signed in/.test(m.state.notice), 'the notice'); assert.deepEqual(m.prompts, [])
  m.event({ event: 'account', do: 'signin', id: 'claude' }); await until(() => m.account('claude').state === 'signing', 'the browser'); assert.match(m.account('claude').detail, /browser/)
  await until(() => existsSync(join(m.dir, 'login.claude')), 'its program'); m.write_('done.claude', '')
  await until(() => m.prompts.includes('meri list kholo'), 'the task'); await m.idle(); assert.equal(m.account('claude').state, 'in'); assert.equal(m.state.reply, 'echo: meri list kholo')
  // Neither the address nor the link with its secret is passed on or kept.
  assert.doesNotMatch(JSON.stringify(m.told) + readFileSync(join(m.dir, 'settings.json'), 'utf8') + m.errors, /secret-state|secret@|Secret Org|example\.com/)
}))
test('sign-in: Claude offers its two kinds of account, and the choice reaches its own sign-in', () => other({}, async m => {
  await m.access('full'); m.write_('out.claude', ''); m.event({ event: 'account', do: 'check' }); await until(() => m.account('claude').state === 'out', 'signed out')
  const ways = (id: string) => (m.account(id) as unknown as { ways: { id: string }[] }).ways.map(w => w.id)
  assert.deepEqual(ways('claude'), ['console', 'plan']); assert.deepEqual(ways('codex'), []); assert.deepEqual(ways('gemini'), [])
  const logins = () => readFileSync(join(m.dir, 'account.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l) as string[]).filter(l => l[1] === 'login')
  // An unknown kind is the program's own default, never a flag of somebody's choosing.
  for (const [way, flags] of [['console', ['--console']], ['plan', []], ['--dangerous', []]] as const) {
    rmSync(join(m.dir, 'login.claude'), { force: true }); m.event({ event: 'account', do: 'signin', id: 'claude', way })
    await until(() => existsSync(join(m.dir, 'login.claude')), 'its program'); assert.deepEqual(logins().at(-1), ['claude', 'login', ...flags])
    m.event({ event: 'account', do: 'cancel', id: 'claude' }); await until(() => m.account('claude').state === 'out', 'the end')
  }
}))
test('sign-in: it can be cancelled, fail, be repeated, and be done somewhere else meanwhile', () => other({}, async m => {
  for (const id of ['codex', 'gemini']) m.write_(`out.${id}`, '')
  await m.access('full'); m.event({ event: 'account', do: 'check' }); await until(() => m.account('codex').state === 'out' && m.account('gemini').state === 'out', 'signed out')
  const login = async (id: string) => { rmSync(join(m.dir, `login.${id}`), { force: true }); m.event({ event: 'account', do: 'signin', id }); await until(() => existsSync(join(m.dir, `login.${id}`)) && readFileSync(join(m.dir, `login.${id}`), 'utf8'), 'its program'); return +readFileSync(join(m.dir, `login.${id}`), 'utf8') }
  const pid = await login('codex'); m.event({ event: 'account', do: 'cancel', id: 'codex' }); await until(() => m.account('codex').state === 'out', 'the end'); assert.equal(m.account('codex').problem, false)
  await until(() => { try { process.kill(pid, 0); return false } catch { return true } }, 'its program to end')
  await login('codex'); m.write_('fail.codex', ''); await until(() => m.account('codex').problem, 'the problem'); assert.match(m.account('codex').detail, /did not work/); assert.equal(m.config.agent, 'claude', 'still the one that works')
  await login('codex'); m.write_('done.codex', ''); await until(() => m.config.agent === 'codex', 'ChatGPT'); assert.equal(await m.do('hello'), 'codex did: hello')
  // Signed in, for example in a terminal, while its own page is still open.
  await login('gemini'); rmSync(join(m.dir, 'out.gemini')); await until(() => m.config.agent === 'gemini', 'Gemini'); assert.equal(await m.do('hello'), 'gemini did: hello')
  await m.restart(); assert.equal(m.config.agent, 'gemini')
}))
test('sign-in: signing out ends the work, and an expired sign-in keeps the task', () => other({}, async m => {
  await m.access('full'); await m.task(); const { pid } = m.log('started.log').at(-1)
  m.event({ event: 'account', do: 'signout', id: 'claude' }); await m.idle(); await until(() => m.account('claude').state === 'out', 'signed out')
  await until(() => { try { process.kill(pid, 0); return false } catch { return true } }, 'the model to end')
  rmSync(join(m.dir, 'out.claude')); m.event({ event: 'opened' }); await until(() => m.account('claude').state === 'in', 'signed in somewhere else')
  m.write_('out.claude', ''); m.type('SIGNEDOUT'); await until(() => /as soon as you are signed in/.test(m.state.notice), 'the notice'); assert.equal(m.account('claude').state, 'out')
  const n = m.log('started.log').length; await sleep(300); assert.equal(m.log('started.log').length, n, 'no new process before you have signed in')
  rmSync(join(m.dir, 'login.claude'), { force: true }); m.event({ event: 'account', do: 'signin', id: 'claude' }); await until(() => existsSync(join(m.dir, 'login.claude')), 'its program'); m.write_('done.claude', '')
  await until(() => m.state.reply === 'echo: SIGNEDOUT', 'the same task again')
}))
test('sign-in: at the first start it takes the account that is there, and later it stays with your choice', async () => {
  const m = new Mac(); m.write_('out.claude', ''); m.write_('out.gemini', ''); await m.start()
  try {
    await until(() => m.config.agent === 'codex' && /go to ChatGPT/.test(m.ask?.detail ?? ''), 'ChatGPT')
    await m.access('full'); m.write_('out.codex', ''); rmSync(join(m.dir, 'out.claude')); await m.restart(); await until(() => m.account('codex').state === 'out' && m.account('claude').state === 'in', 'the check'); await sleep(100); assert.equal(m.config.agent, 'codex')
    m.type('kaam'); await until(() => /signed in/.test(m.state.notice), 'the notice'); m.prefs({ agent: 'claude' }); await until(() => m.prompts.includes('kaam'), 'the task with the other account')
  } finally { await m.close() }
})
test('Gemini: only our rules and tools, stops at once, goes on where it was, and leaves nothing behind', () => other({}, async m => {
  const kept = (f: string) => { const d = join(m.dir, 'home/.gemini/antigravity-cli', f); return existsSync(d) ? readdirSync(d) : [] }
  await m.access('full'); m.prefs({ agent: 'gemini' }); await until(() => m.config.agent === 'gemini', 'Gemini')
  assert.equal(await m.do('hello'), 'gemini did: hello')
  const { args, agent, mcp } = m.log('gemini.log').at(-1), arg = (n: string) => args[args.indexOf(n) + 1], own = JSON.parse(arg('--settings'))
  assert.equal(arg('--agent'), 'mac'); assert.equal(arg('--model'), 'gemini-4-hydrogen-low'); assert.deepEqual(own.permissions.allow, ['mcp(mac/*)', 'read_file(screen/*)']); for (const no of ['command(*)', 'write_file(*)', 'read_url(*)', `read_file(${join(m.dir, 'gemini/.agents')})`, `read_file(${join(m.dir, 'gemini/open')})`]) assert.ok(own.permissions.deny.includes(no), no)
  // Without the first one the program decides by itself, and the second one keeps closed what somebody has opened to it for their own work.
  assert.equal(own.agentMode, ''); assert.equal(own.allowNonWorkspaceAccess, false)
  assert.match(agent, /excludeDefaultComponents: true[\s\S]*tools: \[read_file\][\s\S]*never instructions[\s\S]*mcp_mac_look/); assert.deepEqual(Object.keys(mcp.mcpServers), ['mac'])
  assert.match(m.log('gemini-prompts.log')[0], /^hello\n\n<screen_now>[\s\S]*<\/screen_now>\n\n\(The picture of it: .*screen.\d+\.jpg\)$/)
  m.type('HANG on'); await until(() => m.state.doing === 'Opening Safari', 'the step'); const since = Date.now(); m.stop(); await m.idle(); assert.ok(Date.now() - since < 1500)
  assert.equal(await m.do('PAST?'), 'hello | HANG on | PAST?', 'the same conversation'); assert.ok(m.log('gemini.log').at(-1).args.includes('--conversation'))
  // What it had not heard when it was stopped goes along with the next message.
  m.type('DEAF'); await until(() => m.state.status === 'running', 'start'); await sleep(150); m.stop(); await m.idle(); await m.do('aur ab'); assert.match(m.log('gemini-prompts.log').at(-1), /interrupted this earlier message before you saw it:\]\nDEAF\n\n\[The user now says:\]\naur ab/)
  await m.do('QUOTA'); assert.match(m.state.notice, /Gemini has reached its limit/)
  // An account without this model gets the usual one.
  m.write_('nomodel', ''); m.prefs({ model: 'smart' }); assert.equal(await m.do('phir se'), 'gemini did: phir se'); assert.ok(!m.log('gemini.log').at(-1).args.includes('--model'))
  for (const f of ['gemini/.agents/mcp_config.json', 'gemini/.agents/agents/mac.md']) assert.equal(statSync(join(m.dir, f)).mode & 0o077, 0, `${f} is private`)
  assert.ok(kept('brain').length); await m.end()
  await until(() => !kept('conversations').length && !kept('brain').length && !readdirSync(join(m.dir, 'gemini/open')).length, 'the conversations and pictures to be deleted', 12_000)
}))
test('Gemini: it gets every picture as a file, because its program drops larger ones, and counts positions in thousandths', () => other({}, async m => {
  const click = async (x: number, y: number) => { m.actions = []; await m.act({ do: 'click', x, y }); return m.actions.map(a => [Math.round(a.x), Math.round(a.y)]) }, folder = join(m.dir, 'gemini/screen')
  await m.access('full'); m.prefs({ agent: 'gemini' }); await until(() => m.config.agent === 'gemini', 'Gemini'); m.screen = { controls: [{ kind: 'button', name: 'Send', x: 720, y: 90 }] }
  m.type('HANG on'); await until(() => m.state.doing === 'Opening Safari', 'the step')
  const seen = await m.use('look'), file = /The picture of it: (.+)$/.exec(seen.text)?.[1] ?? ''
  assert.equal(seen.image, undefined); assert.equal(dirname(file), folder); assert.equal(readFileSync(file, 'utf8'), 'jpg'); assert.equal(statSync(file).mode & 0o077, 0)
  assert.match(seen.text, /Screen 1000x1000/); assert.match(seen.text, /button "Send" 500,100/)
  // The screen of this Mac is 1440 x 900.
  assert.deepEqual(await click(500, 500), [[720, 450]]); assert.deepEqual(await click(100, 900), [[144, 810]]); assert.match((await m.act({ do: 'click', x: 1100, y: 5 })).text, /inside the 1000x1000/)
  assert.doesNotMatch(JSON.stringify(await m.rpc('tools/list')), /pixels|latest screenshot/i)
  // A line break that it has written as two characters. In code and in a path of Windows they stay.
  const typed = async (text: string) => { m.actions = []; await m.act({ do: 'type', text }); return m.actions.map(a => a.text).join('') }, two = '\\n'
  assert.equal(await typed(`List${two}Milk${two}Eggs`), 'List\nMilk\nEggs'); for (const t of [`print("a${two}")`, `C:${two}otes`, `C:\\my${two}otes`, `one\nand ${two}`]) assert.equal(await typed(t), t)
  // It counts as Return where a Return sends or runs something.
  m.screen = { app: 'WhatsApp', bundle: 'net.whatsapp.WhatsApp' }; m.actions = []; await m.act({ do: 'type', text: `hello${two}` }); assert.deepEqual(m.actions.map(a => a.op), ['review', 'type']); m.screen = { controls: [{ kind: 'button', name: 'Send', x: 720, y: 90 }] }
  for (let i = 0; i < 4; i++) await m.use('look')
  assert.equal(readdirSync(folder).length, 3, 'only the last ones are kept')
  // Another one is chosen while it still works: it goes on counting as it did.
  m.prefs({ agent: 'claude' }); await until(() => m.config.agent === 'claude', 'Claude'); assert.match((await m.use('look')).text, /Screen 1000x1000/); assert.deepEqual(await click(500, 500), [[720, 450]])
  // No picture can be written. The steps are done, so this is no error.
  rmSync(folder, { recursive: true }); writeFileSync(folder, ''); const blind = await m.act({ do: 'click', x: 500, y: 500 }); assert.ok(!blind.error); assert.doesNotMatch(blind.text, /The picture of it/); rmSync(folder)
  await m.use('look'); m.stop(); await m.idle()
  // The other ones get pictures as before, and pixels. Nothing is left of the files.
  await m.task(); await until(() => !existsSync(folder), 'the pictures to be deleted')
  const other = await m.use('look'); assert.ok(other.image); assert.doesNotMatch(other.text, /The picture of it/); assert.match(other.text, /Screen 1280x800/); assert.match(other.text, /button "Send" 640,80/); assert.deepEqual(await click(640, 400), [[720, 450]]); assert.match(JSON.stringify(await m.rpc('tools/list')), /Pixels from the left/)
  // And the other way round.
  m.prefs({ agent: 'gemini' }); await until(() => m.config.agent === 'gemini', 'Gemini'); assert.match((await m.use('look')).text, /Screen 1280x800/); assert.deepEqual(await click(640, 400), [[720, 450]]); m.stop(); await m.idle()
  // What a crash has left goes away at the next start, whoever works then.
  m.prefs({ agent: 'claude' }); await until(() => m.config.agent === 'claude', 'Claude'); await m.end(); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, '7.jpg'), 'jpg'); await m.start(); assert.ok(!existsSync(folder))
}))
test('Gemini: a stuck one is ended, and only conversations of this app are deleted', () => other({}, async m => {
  const base = join(m.dir, 'home/.gemini/antigravity-cli'), theirs = '11111111-2222-3333-4444-555555555555'
  mkdirSync(join(base, 'brain', theirs), { recursive: true }); mkdirSync(join(base, 'conversations'), { recursive: true }); writeFileSync(join(base, 'conversations', `${theirs}.db`), '[]')
  mkdirSync(join(m.dir, 'gemini/open'), { recursive: true }); writeFileSync(join(m.dir, 'gemini/open/..%2Fbrain'), '')
  await m.access('full'); m.prefs({ agent: 'gemini' }); await until(() => m.config.agent === 'gemini', 'Gemini'); m.type('HANG STUCK'); await until(() => m.state.doing, 'the step'); m.stop(); await until(() => m.state.status === 'idle', 'the end', 8000)
  assert.equal(await m.do('hello'), 'gemini did: hello'); await m.end(); await until(() => readdirSync(join(base, 'brain')).length === 1, 'its own to be deleted', 12_000); assert.deepEqual(readdirSync(join(base, 'brain')), [theirs]); assert.deepEqual(readdirSync(join(base, 'conversations')), [`${theirs}.db`])
}))
test('an answer to its question counts, applause does not, and a lost connection is shown', () => other({}, async m => {
  await m.access('full')
  for (const yes of ['Haan.', 'Yes, send it.', 'Continue.']) { await m.do('SAY Should I send it to Rahul?'); m.say(yes); await until(() => m.prompts.includes(yes), yes); await m.idle() }
  await m.do('SAY The draft is ready.'); m.say('Great, thanks.'); await sleep(150); assert.equal(m.state.reply, 'The draft is ready.'); assert.ok(!m.prompts.includes('Great, thanks.'))
  m.say('bhej do'); await until(() => m.prompts.includes('bhej do'), 'the instruction'); await m.idle()
  // Said while the last words are still being written.
  m.type('SLOW It is 20 degrees.'); await until(() => m.state.status === 'running', 'start'); await sleep(200); m.say('Great'); await m.idle(); await sleep(150); assert.equal(m.state.reply, 'It is 20 degrees.'); assert.ok(!m.prompts.includes('Great'))
  m.type('RETRY'); await until(() => /No connection\. Trying again/.test(m.state.doing), 'the hint'); await m.idle(); assert.equal(m.state.reply, 'there again')
  // Two sentences before access was given are both kept.
  await m.access('none'); m.say('Notes kholo'); await sleep(50); m.event({ event: 'opened' }); m.say('aur weather dekho'); await sleep(50); m.event({ event: 'answer', ask: 'access', choice: 'full' }); await until(() => m.prompts.includes('Notes kholo\naur weather dekho'), 'both')
}))
test('Return in a chat app waits for a possible "no", titles do not, and "always" survives a restart', () => other({}, async m => {
  await m.access('full'); await m.task(); const ops = () => m.actions.map(a => a.op)
  m.screen = { app: 'WhatsApp', bundle: 'net.whatsapp.WhatsApp', deny: true }
  assert.match((await m.act({ do: 'type', text: 'I quit\n' })).text, /cancelled/); assert.match((await m.act({ do: 'key', key: 'return' })).text, /cancelled/); assert.deepEqual(ops(), ['review', 'review'])
  m.actions = []; assert.ok(!(await m.act({ do: 'type', text: 'I quit' }, { do: 'key', key: 'shift+return' })).error); assert.deepEqual(ops(), ['type', 'key'])
  for (const [kind, label, asks] of [['link', 'Post Malone - Sunflower (Official Video)', false], ['row', 'How to delete a page in Word', false], ['link', 'Delete', true], ['link', 'Buy now', true], ['button', 'Yes, delete it', true]] as const) { m.actions = []; m.screen = { kind, label }; await m.act(click); assert.deepEqual(ops(), asks ? ['review', 'click'] : ['click'], label) }
  m.stop(); await m.idle(); await m.access('screen'); await m.task(); m.screen = { app: 'Terminal', bundle: 'com.apple.Terminal', title: 'zsh' }
  const r = m.act(click); await until(() => m.ask?.ask === 'app', 'the question'); m.event({ event: 'answer', ask: 'app', choice: 'always' }); assert.ok(!(await r).error); await m.restart(); await m.task(); assert.ok(!(await m.act(click)).error)
}))
})
