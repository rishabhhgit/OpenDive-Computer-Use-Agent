import { execFile, fork, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { fetchFile, FINDER, have, NEMOTRON, path, type Wanted } from './ears/fetch.ts'
import { tell } from './panel.ts'
import { save, settings } from './settings.ts'
import { cleanEnv, DATA, errText, WIN } from './util.ts'

/**
 * The second listener on a Mac. Apple's recognizer reads what you say, and this reads the same sound again with another model, on this Mac too.
 * Two listeners seldom mishear the same word. Where they differ the AI gets both readings, and works out what you said.
 * Apple's knows English and the languages of India, and this one 27 others. A small third model helps to find out which of them you speak.
 * Its model and library are fetched once, when you first talk, unless you have switched it off or the connection has a limit. Until then, and whenever it is too slow, there is only the first reading.
 */
const DIR = join(DATA, 'ears'), LIBRARY = process.env.OPENDIVE_EARS ?? join(DIR, 'node_modules/transcribe-cpp/dist/index.js'), MODELS = join(DATA, 'models')
/** The library transcribe.cpp (MIT) as its makers have published it, in fixed versions. */
const npm = (name: string, version: string, size: number, sha256: string) => { const file = `${name.split('/').at(-1)}-${version}.tgz`; return { name, file, size, sha256, url: `https://registry.npmjs.org/${name}/-/${file}` } }
const PARTS: (Wanted & { name: string })[] = [
  npm('transcribe-cpp', '0.6.0', 63_766, '8f98b078bb878e515b75464549de61a2c2334956b7b66acf09c35282a22c4633'), npm('@transcribe-cpp/darwin-arm64-metal', '0.6.0', 2_907_098, 'd55dee6c7b9fcf7e3389476c85e3d3bc127b3dcdbae6ea8fef2a2b5415060052'),
  npm('koffi', '3.5.1', 323_549, 'e12040e2224a40a01f8422fd2c7d9333dbd4757f935dc09974024af510b74f93'), npm('@koromix/koffi-darwin-arm64', '3.5.1', 514_563, '6ecf86348be5302bb2edc6c1defc03daffb392e7212ee0512715485ffaae2040'),
]
const possible = !WIN && process.arch === 'arm64' && process.platform === 'darwin' || !!process.env.OPENDIVE_EARS
const there = () => !!process.env.OPENDIVE_EARS || (existsSync(LIBRARY) && have(MODELS, NEMOTRON))

let child: ChildProcess | null = null, ready = false, loading: AbortController | null = null, rest: NodeJS.Timeout | undefined, fails = 0
/** off, missing (it comes when you talk), loading, ready or error */
export const state = () => ({ state: !possible ? 'none' : !settings.ears ? 'off' : loading ? 'loading' : there() ? 'ready' : 'missing', part: 0, text: '' })
const show = (o: object = {}) => tell('ears', { ...state(), ...o })

async function load() {
  if (loading || there()) return
  const mine = loading = new AbortController()
  show()
  try {
    for (const p of PARTS) {
      await fetchFile(DIR, p, () => {}, fetch, mine.signal)
      const to = join(DIR, 'node_modules', p.name)
      rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true })
      await promisify(execFile)('/usr/bin/tar', ['-xzf', join(DIR, p.file), '-C', to, '--strip-components', '1'])
      rmSync(join(DIR, p.file))
    }
    await fetchFile(MODELS, NEMOTRON, part => { if (loading === mine) show({ part }) }, fetch, mine.signal)
    await small()
    if (loading !== mine) return
    loading = null; show(); wake()
  } catch (e) { if (loading !== mine) return; loading = null; console.error('ears:', errText(e)); show({ state: 'error', text: errText(e) }) }
}
/** The model that only names the language. It is small, and without it most languages are still told apart. */
let naming: Promise<void> | null = null
const small = () => naming ??= fetchFile(MODELS, FINDER, () => {}).then(() => { child?.send({ small: path(MODELS, FINDER) }) }, e => { console.error('ears:', errText(e)) }).finally(() => { naming = null })
/** `limited`: the connection is a phone's hotspot or saves data. That is not for a large download that nobody asked for. */
function wake(limited = false) {
  clearTimeout(rest)
  if (child || !settings.ears || !possible || fails > 2) return
  if (!there()) return void (limited || load())
  const c = child = fork(join(import.meta.dirname, `ears/child${extname(import.meta.filename)}`), [path(MODELS, NEMOTRON), process.env.OPENDIVE_EARS ? LIBRARY : pathToFileURL(LIBRARY).href, ...(have(MODELS, FINDER) ? [path(MODELS, FINDER)] : [])], { cwd: DATA, env: cleanEnv(), serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
  c.on('message', (m: { ready?: string; n?: number; text?: string; foreign?: boolean }) => { if (m.ready) { ready = true; fails = 0 } else tell('heard', { n: m.n, text: m.text, foreign: m.foreign === true }) })
  if (!have(MODELS, FINDER) && !limited && !process.env.OPENDIVE_EARS) void small()
  c.on('error', () => {}); c.on('exit', code => { if (child !== c) return; child = null; ready = false; if (code) fails++ })
}
function sleep() { clearTimeout(rest); const c = child; child = null; ready = false; c?.disconnect() }

export function event(d: any) {
  if (d.do === 'wake') wake(d.limited === true)
  // After a while without listening it gives its memory back.
  if (d.do === 'rest') { clearTimeout(rest); rest = setTimeout(sleep, 180_000); rest.unref() }
  if (d.do === 'hear') { if (child && ready) child.send({ n: d.n, sound: Buffer.from(String(d.sound), 'base64'), first: d.first }); else tell('heard', { n: d.n, text: '', foreign: false }) }
  if (d.do === 'on') { save({ ears: true }); fails = 0; show(); void load() }
  if (d.do === 'off') { save({ ears: false }); loading?.abort(); loading = null; sleep(); show() }
}
export function shutdown() { loading?.abort(); sleep() }
