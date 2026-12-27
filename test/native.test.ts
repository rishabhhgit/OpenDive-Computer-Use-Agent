import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { OPEN, STOP } from '../engine/speech.ts'
import { sleep, until } from './helper.ts'

const run = promisify(execFile), from = join(import.meta.dirname, '../native'), dir = mkdtempSync(join(tmpdir(), 'opendive-native-'))
const able = process.platform === 'darwin' && await run('sw_vers', ['-productVersion']).then(r => Number(r.stdout.split('.')[0]) >= 26 && run('xcrun', ['-f', 'swiftc']).then(() => true)).catch(() => false)
const how = { skip: !able && 'needs macOS 26 and Apple\'s command line tools', timeout: 200_000 }
const build = (out: string, files: string[]) => run('swiftc', ['-swift-version', '5', '-parse-as-library', '-suppress-warnings', '-D', 'TESTS', ...files, '-o', join(dir, out)], { maxBuffer: 1e8 })
const swift = readdirSync(from).filter(f => f.endsWith('.swift'))

before(async () => {
  if (!able) return
  mkdirSync(join(dir, 'checks'))
  for (const f of swift) writeFileSync(join(dir, 'checks', f), readFileSync(join(from, f), 'utf8').replace(/^@main /m, ''))
  await Promise.all([
    build('app', swift.map(f => join(from, f))),
    build('run', [...swift.map(f => join(dir, 'checks', f)), join(import.meta.dirname, 'native/Checks.swift')]),
  ])
}, how)
after(() => rmSync(dir, { recursive: true, force: true }))

test('it types, clicks, drags and draws exactly what it should, stops at once, and its windows can be pressed, moved, scrolled and closed', how, async () => {
  // The windows of this test lie behind all others, on the desktop. What it remembers goes into its own folder.
  const lines = (await run(join(dir, 'run'), [], { env: { ...process.env, OPENDIVE_DATA: join(dir, 'checks'), OPENDIVE_ART: join(from, '../art') } })).stdout.trim().split('\n')
  assert.deepEqual(lines.filter(l => !l.startsWith('ok')), []); assert.equal(lines.length, 46)
})

test('an instruction ends with a short pause, but not in the middle of a sentence', how, async t => {
  const voices = (await run('say', ['-v', '?'])).stdout, hindi = voices.match(/^(.+?)\s+hi_IN/m)?.[1]
  const hear = async (name: string, text: string, voice = 'Samantha', ...more: string[]) => {
    const file = join(dir, `${name}.aiff`)
    await run('say', ['-v', voice, '-o', file, text])
    return (await run(join(dir, 'run'), [file, OPEN, STOP, ...more])).stdout.trim().split('\n')
  }
  const said = (l: string[]) => l.filter(x => x.startsWith('said ')).map(x => x.slice(5))
  // Three at a time: each takes two recognizers.
  const [two, late, open] = await Promise.all([
    hear('two', 'Open the calculator. [[slnc 1300]] Now make the window bigger.'),
    hear('late', 'Open the calculator. [[slnc 1300]] Now make the window bigger.', 'Samantha', 'slow'),
    hear('open', 'Open the [[slnc 1100]] calculator app.'),
  ])
  const [stop, pressed, music] = await Promise.all([
    hear('stop', 'Stop.'),
    hear('pressed', 'Open the calculator and then make the window as large as the whole screen. [[slnc 5000]] Show me the calendar.', 'Samantha', 'press'),
    hear('music', 'Stop music.'),
  ])
  if (two.some(l => l.startsWith('failed'))) return t.skip(two.join(' '))
  assert.equal(said(two).length, 2, two.join('\n'))
  // Nothing that is said while no recognizer is ready may be lost, also right after the click. It may arrive as one.
  assert.match(said(late).join(' '), /calculator.*window bigger/i, late.join('\n'))
  assert.equal(said(open).length, 1, open.join('\n')); assert.match(said(open)[0], /^open the calculator/i)
  assert.equal(said(stop).length, 1, stop.join('\n')); assert.match(said(stop)[0], /^(stop|स्टॉप)\W*$/i)
  // This begins like a stop but is a task, so nothing may be cut off after the first word.
  assert.equal(said(music).length, 1, music.join('\n')); assert.match(said(music)[0], /music/i)
  // Stop was pressed in the middle of the first sentence, so all of it is forgotten, and only what comes after it counts.
  assert.equal(said(pressed).length, 1, pressed.join('\n')); assert.match(said(pressed)[0], /^show me the calendar/i)
  for (const l of [two, late, open, stop]) assert.match(l.at(-1)!, /^hearing [1-9]\d* true$/)
  // The second listener knows languages that the first one only writes down by their sound. Then its text is the right one, and the other goes along.
  const [other, same, halt] = await Promise.all([
    hear('other', 'Überprüfe meine Mail.', 'Samantha', 'second=!Überprüfe meine E-Mails.'),
    hear('same', 'Check my mail.', 'Samantha', 'second=Check my male.'),
    hear('halt', 'Arretez.', 'Samantha', 'second=!Arrêtez.'),
  ])
  const also = (l: string[]) => l.filter(x => x.startsWith('also ')).map(x => x.slice(5))
  assert.deepEqual(said(other), ['Überprüfe meine E-Mails.'], other.join('\n')); assert.equal(also(other).length, 1)
  assert.match(said(same).join(), /^check my mail/i); assert.deepEqual(also(same), ['Check my male.']); assert.deepEqual(said(halt), ['Arrêtez.'], halt.join('\n'))
  if (hindi) assert.match(said(await hear('hindi', 'सफ़ारी खोलो और दिल्ली का मौसम दिखाओ', hindi)).join(), /दिल्ली|delhi/i)
})

test('the app starts its engine, answers it, starts it again after a crash, and ends it when it quits', how, async () => {
  const data = join(dir, 'data'), log = join(data, 'log'), engine = join(data, 'engine.mjs')
  mkdirSync(data); writeFileSync(join(data, 'a note.txt'), 'x')
  // A small stand-in for the engine. The first one crashes.
  writeFileSync(engine, `
    import { appendFileSync, existsSync, writeFileSync } from 'node:fs'
    import { createInterface } from 'node:readline'
    const note = o => appendFileSync(${JSON.stringify(log)}, JSON.stringify(o) + '\\n'), send = o => console.log(JSON.stringify(o)), again = existsSync(${JSON.stringify(join(data, 'crashed'))})
    note({ env: [process.env.OPENDIVE_DATA, process.env.EXTRA] })
    createInterface({ input: process.stdin }).on('line', l => {
      const m = JSON.parse(l); note(m)
      if (m.event === 'hello') { send({ id: 1, op: 'config', agents: [{ id: 'claude', title: 'Claude' }], agent: 'claude', access: 'none', stop: '^stop$' }); console.log('not json'); send({ id: 2, op: 'nonsense' }); send({ id: 3, op: 'click', x: 1, y: 1, count: 1 }); send({ id: 5, op: 'opener', file: ${JSON.stringify(join(data, 'a note.txt'))} }); send({ id: 6, op: 'opener', file: ${JSON.stringify(data)} }); send({ id: 7, op: 'opener', file: '/nothing/here.txt' }); send({ id: 8, op: 'launch', bundle: 'com.apple.finder', file: ${JSON.stringify(data)} }); send({ id: 4, op: 'review', text: 'x', seconds: 1 }) }
      if (m.id === 4 && !again) { writeFileSync(${JSON.stringify(join(data, 'crashed'))}, ''); process.exit(1) }
    }).on('close', () => { note({ closed: true }); process.exit(0) })`)
  writeFileSync(join(data, 'app.json'), JSON.stringify({ engine, env: { PATH: process.env.PATH, EXTRA: 'yes' } }))
  const app = spawn(join(dir, 'app'), ['--headless'], { env: { ...process.env, OPENDIVE_DATA: data }, stdio: 'ignore' })
  try {
    const lines = (): any[] => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : []
    await until(() => lines().filter(l => l.event === 'hello').length === 2 && lines().filter(l => l.id === 4).length === 2, 'the second start', 15_000)
    const all = lines()
    assert.deepEqual(all[0].env, [data, 'yes']); assert.equal(all[1].event, 'hello')
    const is = (id: number) => all.find(l => l.id === id)
    assert.equal(typeof is(1).screen, 'boolean'); assert.equal(typeof is(1).control, 'boolean'); assert.match(is(2).error, /Unknown command/)
    // Without an approved app, and before the engine allowed anything, nothing happens on the screen.
    assert.match(is(3).error, /NO_ACCESS|No app was approved/); assert.equal(is(4).ok, false)
    // It knows in which app a file opens, and opens nothing before the engine allows it.
    assert.match(is(5).bundle, /^[\w.-]+$/); assert.equal(is(6).bundle, 'com.apple.finder'); assert.match(is(7).error, /not there any more/); assert.match(is(8).error, /STOPPED/)
    app.kill('SIGTERM')
    await until(() => lines().some(l => l.closed), 'the engine to end')
  } finally { app.kill('SIGKILL'); await sleep(50) }
})
