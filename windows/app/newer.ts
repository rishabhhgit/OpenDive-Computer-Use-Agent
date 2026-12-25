import { spawn } from 'node:child_process'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { createReadStream, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fetchFile, have, path, type Wanted } from '../../engine/ears/fetch.ts'
import type { Board } from '../ui/board.ts'
import { signed } from './signed.ts'

/**
 * Keeps the Windows app up to date. A newer installer is downloaded while you go on working, and "Restart to Update" runs it without any questions.
 * It takes only an installer that is signed with the key this app was built with. scripts/release.ts signs it on the maker's own computer, and only after all tests on a real Windows have passed.
 * Until then there is no "windows.json" in the release, and for this app there is no new version. Nothing about you or your PC is sent with all that.
 */
export interface Source { from: string; key: string }
type State = Board['update']
export const newer = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0
/** An installer that can be fetched. */
type Found = Omit<Wanted, 'then'> & { version: string }
const MOST = 400_000_000

export class Newer {
  private own: string; private source: Source | undefined; private dir: string; private show: (u: State) => void; private limited: () => Promise<boolean>; private get: typeof fetch
  private working = false; private asked = false; private state: State = { state: 'idle', version: '', text: '' }
  /** What is downloaded and only waits for the restart. */
  private waits: Found | null = null
  /** A version that could not put itself in place. It is not tried again and again: you are told, and shown where to get it. The next version is tried as usual. */
  private stuck: string
  constructor(own: string, source: Source | undefined, dir: string, show: (u: State) => void, limited: () => Promise<boolean> = async () => false, get: typeof fetch = fetch) { this.own = own; this.source = source; this.dir = dir; this.show = show; this.limited = limited; this.get = get; this.stuck = this.tried() }
  private set(state: string, version = '', text = '') { this.state = { state, version, text }; this.show(this.state) }

  /** The newest installer there is, if it is really from the maker of this app. */
  private async latest(): Promise<Found | null> {
    let r: Response
    try { r = await this.get(`${this.source!.from}/latest/download/windows.json`, { signal: AbortSignal.timeout(20_000) }) } catch { throw new Error('There is no connection to the updates. Try again later.') }
    // It is still being tested, or nothing has been published yet.
    if (r.status === 404) return null
    if (!r.ok) throw new Error(`The updates cannot be reached (${r.status}). Try again later.`)
    const { version, size, sha256, signature } = (await r.json().catch(() => ({}))) as Record<string, unknown>
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version) || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256) || !Number.isInteger(size) || (size as number) <= 0 || (size as number) > MOST || typeof signature !== 'string') throw new Error('The answer about updates cannot be read.')
    const key = createPublicKey({ key: Buffer.from(this.source!.key, 'base64'), format: 'der', type: 'spki' })
    if (!verify(null, signed(version, size as number, sha256), key, Buffer.from(signature, 'base64'))) throw new Error('The update is not signed by the maker of this app, so it was not used.')
    return { version, size: size as number, sha256, file: `OpenDive-Setup-${version}.exe`, url: `${this.source!.from}/download/v${version}/OpenDive-Setup.exe` }
  }
  /** `asked`: you pressed the button, so you are told how it went. What fails by itself is tried again later. */
  async look(asked: boolean): Promise<void> {
    if (!this.source?.key || this.state.state === 'restarting') return
    if (asked) this.asked = true
    // It is looking already. Then that answer is for you.
    if (this.working) { if (asked && !['getting', 'ready'].includes(this.state.state)) this.set('checking'); return }
    this.working = true
    let version = ''
    try {
      if (this.asked && !this.waits) this.set('checking')
      const next = await this.latest()
      if (this.leaving()) return
      if (!next || !newer(next.version, this.own)) { this.tidy(''); this.waits = null; return this.set('current') }
      if (next.version === this.stuck) { this.tidy(''); return this.set('stuck', next.version) }
      if (this.waits?.version === next.version) return this.set('ready', next.version)
      // The connection of a phone is not for 120 MB, unless you ask for it.
      if (!have(this.dir, next) && !this.asked && await this.limited()) return
      version = next.version
      this.set('getting', version); this.tidy(next.file)
      await fetchFile(this.dir, next, () => {}, this.get)
      if (!await this.right(next)) { rmSync(path(this.dir, next), { force: true }); throw new Error('The update did not arrive complete. Try again later.') }
      this.waits = next; this.set('ready', version)
    } catch (e) {
      if (this.leaving()) return
      if (this.waits) this.set('ready', this.waits.version)
      else if (this.asked || version) this.set('error', version, e instanceof Error ? e.message : String(e))
    } finally { this.working = false; this.asked = false }
  }
  /** Runs the installer. It waits until this app has gone, changes it and opens it again. Your settings, models and accounts are in another folder and stay. Returns whether this app may end now. */
  async restart(run: (file: string, args: string[]) => void | Promise<void> = start): Promise<boolean> {
    const w = this.waits
    if (!w || this.state.state !== 'ready') return false
    // A second press must not start it twice.
    this.set('restarting', w.version)
    try {
      // It has been lying here since the download, so it is looked at once more.
      if (!await this.right(w)) { rmSync(path(this.dir, w), { force: true }); throw new Error('The update is not what it was any more, so it was thrown away. Try again.') }
    } catch (e) { this.waits = null; this.set('error', w.version, e instanceof Error ? e.message : String(e)); return false }
    // If Windows does not let it start, as a virus scanner or the rules of a company may want it, this app has to stay. Nothing would bring it back.
    try { writeFileSync(join(this.dir, 'tried'), w.version); await run(path(this.dir, w), ['--updated', '/S', '--force-run']); return true } catch (e) { console.error('update:', e); this.waits = null; this.stuck = w.version; this.set('stuck', w.version); return false }
  }
  /** The version the last installer was for, if this is still an older one. Then that installer has started, but given up. */
  private tried() {
    const note = join(this.dir, 'tried')
    try { const v = readFileSync(note, 'utf8'); if (/^\d+\.\d+\.\d+$/.test(v) && newer(v, this.own)) return v; rmSync(note, { force: true }) } catch { /* there was no update yet */ }
    return ''
  }
  private leaving() { return this.state.state === 'restarting' }
  private async right(w: Found) {
    try { const h = createHash('sha256'); for await (const d of createReadStream(path(this.dir, w), { highWaterMark: 1 << 20 })) h.update(d as Buffer); return h.digest('hex') === w.sha256 } catch { return false }
  }
  /** Installers of other versions are of no use any more. */
  private tidy(but: string) { try { for (const f of readdirSync(this.dir)) if (f.startsWith('OpenDive-Setup-') && !(but && f.startsWith(but))) rmSync(join(this.dir, f), { force: true }) } catch { /* there is no such folder yet */ } }
}
/** It has to outlive this app. Whether it could start is only known a moment later. */
export const start = (file: string, args: string[]) => new Promise<void>((ok, no) => { const p = spawn(file, args, { detached: true, stdio: 'ignore' }); p.once('spawn', () => { p.unref(); ok() }); p.once('error', no) })
