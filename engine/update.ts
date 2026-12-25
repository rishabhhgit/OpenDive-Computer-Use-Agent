import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { accessSync, constants, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tell } from './panel.ts'
import { DATA, errText, UserError, WIN } from './util.ts'

/**
 * Keeps the app up to date. A newer version is downloaded and built on this Mac while you go on working. "Restart to Update" then only has to put it in place.
 * An app from the disk image has no tools to build with. It downloads the finished app instead, and engine/swap.ts puts that in place.
 * It takes nothing but versions signed with the key this app was built with: an update gets all the permissions of the app, so a download alone is not to be trusted.
 */
interface Own { version: string; updates?: { from: string; key: string }; whole?: boolean }
/** Written by scripts/app.ts when the app was installed. Without it, as in the tests, there are no updates. `whole`: this engine lies inside a finished app. */
const own: Own = (() => { try { return JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8')) } catch { return { version: '' } } })()
const on = !WIN && !!own.updates?.key
/** Where that app is. It says so itself. */
const APP = own.whole ? process.env.OPENDIVE_APP ?? '' : ''
const DIR = join(DATA, 'update'), MARK = join(DIR, 'ready'), SCRIPT = own.whole ? join(DIR, 'OpenDive.app/Contents/Resources/engine/swap.ts') : join(DIR, 'source/scripts/app.ts')
/** How often it looks. That is one small file, so everybody can have a new version minutes after it came out. */
const OFTEN = 300_000, MOST = 250_000_000

export const newer = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0
/** What is signed. The version is part of it, so an old version cannot be passed off as a new one. */
export const signed = (version: string, sha256: string, whole = false) => Buffer.from(`OpenDive ${whole ? 'app ' : ''}${version} ${sha256}`)

/** idle: nothing is known yet. current: this is the newest version. */
type State = 'idle' | 'checking' | 'current' | 'getting' | 'ready' | 'restarting' | 'error'
let state: State = 'idle', working = false, builder: ChildProcess | undefined
/** A version that could not be built or unpacked here. Trying it again and again would only heat the Mac. */
let failed = ''
/** The restart was pressed. From then on the new version is being put in place, and nothing here may touch it. */
const leaving = () => state === 'restarting'
function show(to: State, version = '', text = '') { state = to; tell('update', { state: to, version, text }) }

async function get(path: string, ms: number): Promise<Buffer | null> {
  try {
    const r = await fetch(`${own.updates!.from}/${path}`, { signal: AbortSignal.timeout(ms) })
    if (r.status === 404) return null
    if (!r.ok) throw new UserError(`The updates cannot be reached (${r.status}). Try again later.`)
    if (Number(r.headers.get('content-length')) > MOST) throw new UserError('The update is larger than it should be.')
    return Buffer.from(await r.arrayBuffer())
  } catch (e) { throw e instanceof UserError ? e : new UserError('There is no connection to the updates. Try again later.') }
}
/** The newest version there is, if it is really from the maker of this app. */
async function latest(): Promise<{ version: string; sha256: string } | null> {
  const d = await get('latest/download/latest.json', 20_000)
  // Nothing has been published yet.
  if (!d) return null
  let o: any
  try { o = JSON.parse(d.toString()) } catch { throw new UserError('The answer about updates cannot be read.') }
  const { version, sha256, signature } = own.whole ? { version: o?.version, ...o?.app } : o ?? {}
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[0-9a-f]{64}$/.test(sha256) || typeof signature !== 'string') throw new UserError('The answer about updates cannot be read.')
  const key = createPublicKey({ key: Buffer.from(own.updates!.key, 'base64'), format: 'der', type: 'spki' })
  if (!verify(null, signed(version, sha256, own.whole), key, Buffer.from(signature, 'base64'))) throw new UserError('The update is not signed by the maker of this app, so it was not used.')
  return { version, sha256 }
}
function command(cmd: string, args: string[]) {
  return new Promise<void>((ok, fail) => {
    let err = ''
    const p = builder = spawn(cmd, args, { cwd: DATA, stdio: ['ignore', 'ignore', 'pipe'] })
    p.stderr!.on('data', d => { err = (err + d).slice(-4000) })
    p.on('error', fail).on('close', code => { builder = undefined; if (code) fail(new Error(err.trim() || `${cmd} ended with ${code}`)); else ok() })
  })
}
/** macOS runs an app that was never moved out of its disk image or the downloads from a place of its own, where nothing can be replaced. */
function movable() { try { if (!APP || APP.includes('/AppTranslocation/')) return false; accessSync(APP, constants.W_OK); accessSync(dirname(APP), constants.W_OK); return true } catch { return false } }
/** The version that is already built and only waits for the restart. */
function waiting(): string { try { return existsSync(join(DIR, 'OpenDive.app')) && existsSync(SCRIPT) ? readFileSync(MARK, 'utf8').trim() : '' } catch { return '' } }

/** You pressed the button, so you are told how it went. What fails by itself is only noted in the log. */
let asked = false
async function check(pressed: boolean) {
  if (!on || leaving()) return
  if (pressed) asked = true
  // It is looking already. Then that answer is for you.
  if (working) { if (pressed && state !== 'getting' && state !== 'ready') show('checking'); return }
  working = true
  let version = ''
  const have = waiting()
  try {
    if (asked && !have) show('checking')
    const next = await latest()
    if (leaving()) return
    if (!next || !newer(next.version, own.version)) return show('current')
    if (next.version === have) return show('ready', have)
    version = next.version
    if (version === failed && !asked) return
    if (own.whole && !movable()) throw new UserError('Move OpenDive into the Applications folder and open it there. Then it can update itself.')
    show('getting', version)
    const file = await get(`download/v${version}/${own.whole ? 'OpenDive-mac.zip' : 'opendive.tar.gz'}`, 1_200_000)
    if (!file || createHash('sha256').update(file).digest('hex') !== next.sha256) throw new UserError('The update did not arrive complete. Try again later.')
    rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true, mode: 0o700 })
    const pack = join(DIR, 'pack')
    writeFileSync(pack, file)
    if (own.whole) {
      try { await command('/usr/bin/ditto', ['-x', '-k', pack, DIR]); await command('/usr/bin/codesign', ['--verify', '--strict', join(DIR, 'OpenDive.app')]) } catch (e) { failed = version; throw e }
      rmSync(pack); writeFileSync(MARK, version)
      if (waiting() !== version) throw new Error('The download is not complete')
      return show('ready', version)
    }
    mkdirSync(join(DIR, 'source'))
    await command('/usr/bin/tar', ['-xzf', pack, '-C', join(DIR, 'source'), '--strip-components', '1'])
    rmSync(pack)
    // The new version knows best how it is built.
    try { await command(process.execPath, [SCRIPT, 'prepare', DIR]) } catch (e) { failed = version; throw e }
    if (waiting() !== version) throw new Error('The build is not complete')
    show('ready', version)
  } catch (e) {
    console.error('update:', errText(e))
    if (leaving()) return
    const still = waiting()
    if (still && newer(still, own.version)) show('ready', still)
    else if (asked || version) show('error', version, e instanceof UserError ? e.message : `Version ${version} could not be ${own.whole ? 'installed' : 'built'} on this Mac. Details are in engine.log.`)
  } finally { working = false; asked = false }
}
/** It has to outlive this engine and the app. It waits for the app to quit, puts the new one in its place and opens it. */
function restart() {
  const version = waiting()
  if (state !== 'ready' || !version) return
  // A second press must not start it twice.
  state = 'restarting'
  const log = openSync(join(DATA, 'engine.log'), 'a', 0o600)
  const p = spawn(process.execPath, own.whole ? [SCRIPT, APP, DIR, String(process.ppid)] : [SCRIPT, 'swap', DIR], { cwd: DATA, detached: true, stdio: ['ignore', log, log] })
  p.on('error', e => { console.error('update:', errText(e)); show('error', version, 'The update could not be started. Try again.') })
  p.on('spawn', () => { p.unref(); show('restarting', version) })
}

export function event(what: string) {
  if (what === 'check') void check(true)
  if (what === 'restart') restart()
}
export function begin() {
  if (!on) return
  const have = waiting()
  // Built before you quit the app the last time. An older one is of no use any more.
  if (have && newer(have, own.version)) show('ready', have); else { rmSync(DIR, { recursive: true, force: true }); show('idle') }
  void check(false)
  setInterval(() => void check(false), OFTEN).unref()
}
export function shutdown() { builder?.kill() }
