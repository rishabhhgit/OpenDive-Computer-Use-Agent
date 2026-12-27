import { existsSync, type Dirent } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { WIN } from './util.ts'

// Finds the user's files and folders by what they are called. Looking for one in the pictures of Finder takes many steps, and small names are misread.
// It reads only names and dates, never what is in a file. Nothing is written down, and hidden files, programs and system folders are left out.

export const KINDS = ['folder', 'document', 'pdf', 'spreadsheet', 'presentation', 'picture', 'video', 'audio', 'archive', 'app'] as const
export type Kind = typeof KINDS[number]
export const PLACES = ['desktop', 'documents', 'downloads', 'pictures', 'videos', 'music'] as const
const ENDS: Record<Exclude<Kind, 'folder'>, string> = {
  document: 'doc docx odt rtf rtfd txt md pages tex epub html htm wpd log', pdf: 'pdf', spreadsheet: 'xls xlsx xlsm csv tsv numbers ods', presentation: 'ppt pptx key odp',
  picture: 'jpg jpeg png heic heif gif webp tif tiff bmp svg psd ai raw cr2 nef dng', video: 'mp4 mov mkv avi webm m4v wmv flv', audio: 'mp3 m4a wav flac aac ogg aiff wma', archive: 'zip rar 7z tar gz tgz bz2 xz iso', app: 'app exe msi dmg pkg lnk appimage',
}
const KIND = new Map(Object.entries(ENDS).flatMap(([k, all]) => all.split(' ').map(e => [e, k as Kind])))
/** Folders that macOS shows as one file. */
const PACK = /\.(app|photoslibrary|musiclibrary|tvlibrary|imovielibrary|fcpbundle|bundle|framework|xcodeproj|xcworkspace|pages|numbers|key|rtfd|band|logicx|sparsebundle|dsym|playground|plugin|kext|appex)$/i
/** Folders full of files that nobody has made or would ask for. */
const DULL = new Set(['node_modules', '__pycache__', 'site-packages', 'venv', 'vendor', 'bower_components', 'deriveddata', '$recycle.bin', 'system volume information', 'appdata', 'application data', 'windows', 'program files', 'program files (x86)', 'programdata', 'perflogs', 'recovery', 'msocache'])
/** What guards passwords stays out of sight, like the apps for it. */
const SECRET = /\.(kdbx?|1pif|1pux|opvault|agilekeychain|keychain(-db)?|pem|p12|pfx|ppk)$/i

export interface Found { path: string; name: string; kind: Kind | 'file'; /** The folders it lies in, as people say them: "Desktop/Jobs". */ in: string; changed: number; score: number }
interface Entry { path: string; name: string; folder: boolean; /** The folder in the user's own one it lies in, such as "desktop". */ place: string; deep: number; in: string }

const HOME = process.env.OPENDIVE_FILES ?? homedir(), MOST = 120_000, TIME = 1800, FRESH = 20_000
/** Where to begin, the likely places first. */
function roots(): { path: string; place: string; in: string }[] {
  const out: { path: string; place: string; in: string }[] = [], add = (path: string, place: string, name: string) => { if (existsSync(path) && !out.some(r => r.path === path)) out.push({ path, place, in: name }) }
  const names: [string, string][] = [['Desktop', 'desktop'], ['Documents', 'documents'], ['Downloads', 'downloads'], ['Pictures', 'pictures'], [WIN ? 'Videos' : 'Movies', 'videos'], ['Music', 'music']]
  // OneDrive often takes the place of the desktop and the documents.
  const clouds = WIN && !process.env.OPENDIVE_FILES ? [...new Set([process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial].filter((d): d is string => !!d))] : []
  for (const [n, place] of names) { add(join(HOME, n), place, n); for (const c of clouds) add(join(c, n), place, `OneDrive/${n}`) }
  if (!WIN) add(join(HOME, 'Library/Mobile Documents/com~apple~CloudDocs'), 'icloud', 'iCloud Drive')
  for (const c of clouds) add(c, 'onedrive', 'OneDrive')
  add(HOME, 'home', 'Home')
  // Many PCs have a second drive for files.
  if (WIN && process.platform === 'win32' && !process.env.OPENDIVE_FILES) for (const l of 'DEFGH') add(`${l}:\\`, l.toLowerCase(), `${l}:`)
  return out
}

let kept: { at: number; list: Entry[]; closed: string[] } | null = null, going: Promise<{ list: Entry[]; closed: string[] }> | null = null
/** Every file and folder there is. The first time macOS may ask the user about a folder: `asks` is told, and it waits for the answer. */
function all(asks: () => void): Promise<{ list: Entry[]; closed: string[] }> {
  if (kept && Date.now() - kept.at < FRESH) return Promise.resolve(kept)
  return going ??= walk(asks).then(r => { kept = { ...r, at: Date.now() }; return r }).finally(() => { going = null })
}
async function walk(asks: () => void) {
  const list: Entry[] = [], closed: string[] = [], start = roots(), own = new Set(start.map(r => r.path))
  const read = (path: string) => readdir(path, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EPERM' || e.code === 'EACCES') { const r = start.find(r => r.path === path); if (r) closed.push(r.in) } return [] as Dirent[] })
  let next: Omit<Entry, 'name' | 'folder'>[] = []
  const take = (at: Omit<Entry, 'name' | 'folder'>, files: Dirent[]) => {
    for (const f of files) {
      if (f.name.startsWith('.') || f.name.startsWith('~$') || SECRET.test(f.name) || list.length >= MOST) continue
      const path = join(at.path, f.name), pack = PACK.test(f.name), dir = f.isDirectory()
      if (own.has(path) || dir && (DULL.has(f.name.toLowerCase()) || at.place === 'home' && at.deep === 0 && f.name === 'Library')) continue
      // A link is as good as what it leads to, but it is not followed any further.
      if (!dir && !f.isFile() && !f.isSymbolicLink()) continue
      list.push({ path, name: f.name, folder: dir && !pack, place: at.place, deep: at.deep, in: at.in })
      if (dir && !pack && at.deep < 9) next.push({ path, place: at.place, deep: at.deep + 1, in: at.in === 'Home' ? f.name : `${at.in}/${f.name}` })
    }
  }
  // The first look into each place. While macOS asks the user, it does not answer.
  const first = Promise.all(start.map(async r => take({ path: r.path, place: r.place, deep: 0, in: r.in }, await read(r.path))))
  let timer: NodeJS.Timeout | undefined, ready = false
  void first.then(() => { ready = true })
  await Promise.race([first, new Promise(ok => { timer = setTimeout(ok, 1200) })]); clearTimeout(timer)
  if (!ready) { asks(); await Promise.race([first, new Promise(ok => { timer = setTimeout(ok, 40_000) })]); clearTimeout(timer) }
  // Level by level, so that what lies near is there even if there is no time for the rest.
  for (const end = Date.now() + TIME; next.length && list.length < MOST && Date.now() < end;) {
    const now = next; next = []
    for (let i = 0; i < now.length && Date.now() < end; i += 48) await Promise.all(now.slice(i, i + 48).map(async d => take(d, await read(d.path))))
  }
  return { list, closed }
}

// ---------- what a name sounds like ----------
/** Words that say nothing about which file it is. */
const EMPTY = new Set('the a an my our your this that file files folder document documents named called name of for from in on at with to and or is please open wala wali wale ki ka ke ko mera meri mere hai jo wo vo naam'.split(' '))
export const words = (t: string) => t.normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/(\p{L})(\p{N})/gu, '$1 $2').replace(/(\p{N})(\p{L})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
/** How many letters are different, but no more than `most` + 1. */
function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const was = row; row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(was[j] + 1, row[j - 1] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (Math.min(...row) > most) return most + 1
  }
  return row[b.length]
}
/** How well one word fits another, from 0 to 1. Speech is often written down as a similar word. */
function fits(want: string, has: string): number {
  if (want === has) return 1
  if (want.length > 2 && has.startsWith(want)) return 0.92
  if (has.length > 3 && want.startsWith(has)) return 0.84
  if (want.length > 3 && has.includes(want)) return 0.8
  const most = want.length > 7 ? 2 : want.length > 3 ? 1 : 0, d = most && !/^\p{N}+$/u.test(want) ? apart(want, has, most) : 9
  return d <= most ? 0.86 - 0.08 * d : 0
}
/** How well a name fits what was asked for. The folders around it count a little: "the invoice in the client folder". */
function score(want: string[], e: Entry): number {
  const end = extname(e.name), stem = words(e.folder ? e.name : basename(e.name, end)), kind = words(end), around = words(e.in)
  let sum = 0; const used = new Set<number>()
  for (const w of want) {
    let best = kind.includes(w) ? 0.95 : 0, at = -1
    stem.forEach((s, i) => { const f = fits(w, s); if (f > best) { best = f; at = i } })
    if (at >= 0) used.add(at)
    if (best < 0.7) best = Math.max(best, ...around.map(a => fits(w, a) * 0.72), 0)
    sum += best
  }
  const one = want.join(''), name = stem.join(''), most = Math.floor(one.length / 5)
  // Written in one word or in several: "open dive", "OpenDive".
  const whole = one === name ? 1 : one.length > 3 && name.startsWith(one) ? 0.95 : one.length > 5 && name.includes(one) ? 0.92 : most && apart(one, name, most) <= most ? 0.9 : 0
  const s = Math.max(sum / want.length, whole)
  // Of two names that both have these words, the one with less besides them is meant.
  return s - (whole === 1 ? 0 : 0.1 * (1 - (used.size || (whole ? stem.length : 0)) / Math.max(1, stem.length)))
}
const kindOf = (e: Entry): Found['kind'] => (e.folder ? 'folder' : KIND.get(extname(e.name).slice(1).toLowerCase()) ?? 'file')
const isKind = (e: Entry, k: string) => { const has = kindOf(e); return has === k || k === 'document' && (has === 'pdf' || has === 'spreadsheet' || has === 'presentation') }
/** "Desktop" also when it is written some other way. */
const placeOf = (t: string) => ({ movies: 'videos', movie: 'videos', video: 'videos', photos: 'pictures', images: 'pictures', download: 'downloads', document: 'documents', 'icloud drive': 'icloud' } as Record<string, string>)[t] ?? t

export interface Query { /** Words of its name. Several guesses with | between them. */ name?: string; kind?: string; where?: string }
/** The best ones first. `closed`: places the user has not allowed to look into. `wide`: nothing fitted where it should be, so these are from elsewhere or of another kind. */
export async function search(q: Query, asks: () => void = () => {}): Promise<{ found: Found[]; closed: string[]; wide: boolean }> {
  const { list, closed } = await all(asks), kind = (KINDS as readonly string[]).includes(q.kind ?? '') ? q.kind! : '', place = placeOf((q.where ?? '').trim().toLowerCase())
  const guesses = (q.name ?? '').split('|').map(g => { const w = words(g), less = w.filter(x => !EMPTY.has(x)); return less.length ? less : w }).filter(g => g.length)
  const inside = (e: Entry) => !place || e.place === place || words(e.in).some(w => words(place).some(p => fits(p, w) > 0.85))
  const look = (strict: boolean) => {
    const out: (Entry & { score: number })[] = []
    for (const e of list) {
      if (strict && (kind && !isKind(e, kind) || !inside(e))) continue
      if (!guesses.length) { if (strict) out.push({ ...e, score: 0.5 }); continue }
      const s = Math.max(...guesses.map(g => score(g, e)))
      if (s >= 0.58) out.push({ ...e, score: s - 0.004 * e.deep + (['desktop', 'documents', 'downloads'].includes(e.place) ? 0.02 : 0) - (kind && !isKind(e, kind) ? 0.1 : 0) })
    }
    return out
  }
  let hits = look(true), wide = false
  if (!hits.length && guesses.length && (kind || place)) { hits = look(false); wide = hits.length > 0 }
  // Of many that fit equally well only the newest are looked at more closely.
  hits.sort((a, b) => b.score - a.score || a.deep - b.deep)
  const near = await Promise.all(hits.slice(0, guesses.length ? 80 : 1500).map(async h => ({ h, changed: await stat(h.path).then(s => Math.max(s.mtimeMs, Math.min(s.birthtimeMs, Date.now())), () => 0) })))
  const found = near.filter(n => n.changed).map(({ h, changed }): Found => ({ path: h.path, name: h.name, kind: kindOf(h), in: h.in, changed, score: h.score + 0.04 * Math.exp(-(Date.now() - changed) / 60 / 86_400_000) }))
  found.sort(guesses.length ? (a, b) => b.score - a.score : (a, b) => b.changed - a.changed)
  return { found: found.slice(0, 12), closed, wide }
}
/** Whether the first one is surely meant. */
export function clear(l: Found[]): boolean {
  const [a, b] = l
  if (!a) return false
  if (!b) return a.score >= 0.7 || a.score < 0.56
  // The same name twice, as a document and as a PDF, in two folders or from two years: the newer one is first.
  const plain = (f: Found) => words(basename(f.name, extname(f.name))).filter(w => !/^\p{N}+$/u.test(w)).join('')
  return a.score >= 0.8 && (a.score - b.score >= 0.04 || plain(a) === plain(b))
}
const DAY = 86_400_000
/** "2 days ago" */
export const age = (at: number, now = Date.now()) => { const d = Math.floor((now - at) / DAY); return now - at < 3_600_000 ? 'just now' : d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 60 ? `${d} days ago` : d < 730 ? `${Math.round(d / 30)} months ago` : `${Math.round(d / 365)} years ago` }
/** For the tests, and after something was moved. */
export const forget = () => { kept = null }
