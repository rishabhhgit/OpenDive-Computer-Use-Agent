import type { Again } from '../../engine/ears/again.ts'
import type { Ear, Live } from '../../engine/ears/open.ts'
import type { Reading } from '../../engine/ears/which.ts'

// Decides when someone is speaking and turns each stretch of speech into text. Works on sound alone, 16,000 numbers a second, so it can be tested without a microphone.
// The same rules about pauses, noise and "stop" as in native/Voice.swift on the Mac.

export const RATE = 16_000
/** `maybe`: the same as `final`, a moment earlier. You have paused, but not long enough yet to be surely done. `after`: seconds since the last sound. */
export type Said = { level: number } | { hearing: boolean } | { maybe: string; other?: string } | { final: string; other?: string; after?: number }

/** One stretch of speech. `text`: what the quick listener has understood so far, `at`: when that last changed, and `reached`: how far it has listened.
 * `ended`: when its last sound was, and `silence`: for how long it was quiet after it before somebody went on.
 * `early`: what the others make of it, begun as soon as you may be done, up to which sound, and how they are told what the quick listener has understood. */
interface Piece { early: { upTo: number; read: ReturnType<Again>; tell: (quick: Reading | null) => void } | null; reading: boolean; sound: Float32Array[]; began: number; ended: number; silence: number; era: number; text: string; at: number; reached: number; over: boolean; todo: Float32Array[]; live: Promise<Live | null>; busy: Promise<void> }
const some = (t: string) => /[\p{L}\p{N}]/u.test(t), size = (l: Float32Array[]) => l.reduce((n, s) => n + s.length, 0)
export function join(l: Float32Array[]) { const all = new Float32Array(size(l)); let at = 0; for (const s of l) { all.set(s, at); at += s.length } return all }

export class Listener {
  /** Words that stop the agent. They are passed on at once instead of waiting for a longer pause. */
  urgent: (t: string) => boolean = () => false
  /** Whether a text stops in the middle of a sentence, as in "open the". */
  unfinished: (t: string) => boolean = () => false
  /** Seconds of silence that end an instruction. Short, so work starts while you are still describing the rest, but longer when the sentence is not finished. */
  pause = 0.65; longPause = 1.7
  /** What is on the screen, so that names are written right. */
  names: string[] = []
  /** The first one follows you while you speak. `again`: reads a stretch once more with everything else this PC has, and decides which reading counts. */
  private tell: (s: Said) => void; private first: Ear
  again: Again | null
  /** Three times in a row that took too long. */
  slow: () => void = () => {}
  /** Seconds of sound since the start. */
  private t = 0
  private floor = 0.002; private steady = 0; private same = 0; private shown = 0; private recent: Float32Array[] = []
  private loudAt = -10; private open: Piece | null = null; private closed: Piece | null = null; private closing = 0; private era = 0; private last: Promise<void> = Promise.resolve(); private late = 0
  /** What was said and has not been passed on yet, as each of the two has read it. */
  private said: { a: string; b: string } = { a: '', b: '' }; private shownUnsent = false; private ended = false

  constructor(tell: (s: Said) => void, first: Ear, again: Again | null = null) { this.tell = tell; this.first = first; this.again = again }

  /** Someone may be speaking, even if no word has been recognised yet. */
  get talking() { return !!this.open || this.closing > 0 }
  /** What was said and not passed on yet. */
  get unsent() { return this.joined(this.said.a, this.open?.era === this.era ? this.open.text : '') }
  /** You pressed Stop: what you were just saying must not start anything afterwards. It listens on until you pause, so that the rest of the sentence is forgotten too. */
  forget() { this.era++; this.said = { a: '', b: '' }; if (this.open) this.open.at = this.open.reached; this.note() }
  stop() { this.ended = true; this.era++; this.said = { a: '', b: '' }; const p = this.open; this.open = null; if (p) { p.over = true; void p.live.then(l => l?.end()).catch(() => {}) } this.note() }

  /** A recognizer puts a full stop after every stretch, also where you only paused in the middle of a sentence. */
  private joined(a: string, b: string) { return !a || !b ? a + b : `${this.unfinished(a) ? a.replace(/[ .।…]+$/, '') : a} ${b}` }
  private note() { const on = !!this.unsent; if (on !== this.shownUnsent) { this.shownUnsent = on; this.tell({ hearing: on }) } }

  /** The next piece from the microphone, best about 40 ms long. */
  add(sound: Float32Array) {
    if (this.ended || !sound.length) return
    const long = sound.length / RATE, k = long / 0.043
    this.t += long
    let sum = 0
    for (const x of sound) sum += x * x
    const volume = Math.sqrt(sum / sound.length)
    // The room's own noise: falls quickly, rises slowly. A fan is steady and a voice never is, so sound that stayed the same for a second and a half is the room, however loud.
    if (volume > this.steady * 0.85 && volume < this.steady * 1.18) this.same += long; else { this.steady = volume; this.same = 0 }
    const fall = 0.7 ** k
    this.floor = volume < this.floor ? this.floor * fall + volume * (1 - fall) : Math.min(0.03, this.same > 1.5 ? Math.max(this.floor, this.steady) : this.floor * 1.004 ** k + 0.000002 * k)
    // A voice from across the room is ten times quieter than one at the screen, and it can still be read.
    const loud = volume > Math.max(0.003, this.floor * 3)
    // In decibels above that noise, which is how loud it sounds.
    if (this.t - this.shown > 0.06) { this.shown = this.t; this.tell({ level: Math.max(0, Math.min(1, (20 * Math.log10(Math.max(volume, 1e-6) / Math.max(this.floor, 0.0015)) - 8) / 26)) }) }
    if (loud) this.loudAt = this.t
    // The moment before is included, or the first sound of the first word is lost.
    if (!this.open && loud) this.open = this.begin()
    if (this.open) this.hear(this.open, sound); else { this.recent.push(sound); while (size(this.recent) - this.recent[0].length > 0.4 * RATE) this.recent.shift() }
    this.watch()
  }
  private begin(): Piece {
    if (this.closed) { this.closed.silence = this.t - this.closed.ended; this.closed = null }
    const p: Piece = { early: null, reading: false, sound: [], began: this.t, ended: this.t, silence: 0, era: this.era, text: '', at: this.t, reached: this.t, over: false, todo: [], live: this.first.live ? this.first.live().catch(() => null) : Promise.resolve(null), busy: Promise.resolve() }
    for (const s of this.recent) this.hear(p, s)
    this.recent = []
    return p
  }
  private hear(p: Piece, sound: Float32Array) {
    p.sound.push(sound); p.todo.push(sound)
    // On a slow PC several pieces go in together, so it does not fall behind more and more.
    p.busy = p.busy.then(async () => {
      const l = await p.live
      if (!l) { p.reached = this.t; p.todo = []; return }
      if (!p.todo.length || p.over) return
      const all = join(p.todo), to = this.t
      p.todo = []
      const text = (await l.feed(all)).trim()
      p.reached = to
      if (text !== p.text) { p.text = text; p.at = to; if (p === this.open) { this.note(); this.watch() } }
    }).catch(() => {})
  }
  /** Seconds of silence that end what has been said so far. */
  private get rest() { return this.unfinished(this.said.a) ? this.longPause : this.pause }
  private watch() {
    const quiet = this.t - this.loudAt, p = this.open
    if (p) {
      // A short burst is often a command such as "stop", so it is read quickly. If more follows, the parts are joined.
      const short = this.loudAt - p.began < 1.2, gone = p.era !== this.era
      // In a noisy room there is never silence, so words that stopped changing also count.
      const stuck = (gone || !!p.text) && p.reached - p.at > (gone ? 2 : this.urgent(p.text) ? 0.5 : 2.5)
      // If you go on after all, that was for nothing, and it reads again at the end. In a long speech it waits for the end.
      if (this.again && quiet > 0.2 && !gone && p.early?.upTo !== this.loudAt && this.t - p.began < 15 && !this.urgent(p.text)) {
        // What it has begun to read was only a part of it.
        p.early?.tell(null); p.early = null
        if (!p.reading) { p.reading = true; p.early = this.read(p, () => { p.reading = false }) }
      }
      if (quiet > (short ? 0.28 : 0.5) || stuck || this.t - p.began > 40) this.close(p)
    }
    if (this.closing || !this.said.a) return
    // With music in the room there is always sound, but sound without words is not you going on. The first word can take a moment to be recognised.
    if (this.open) { if (this.first.live && !this.open.text && this.open.reached - this.open.began > (this.unfinished(this.said.a) ? 3.5 : 2.4)) this.send() }
    else if (quiet > this.rest || this.urgent(this.said.a)) this.send()
  }
  private read(p: Piece, done = () => {}): NonNullable<Piece['early']> {
    let tell!: (quick: Reading | null) => void
    const quick = new Promise<Reading | null>(ok => { tell = ok })
    return { upTo: this.loudAt, tell, read: this.again!(join(p.sound), this.names, quick).catch(() => null).finally(done) }
  }
  private close(p: Piece) {
    p.over = true; p.ended = this.loudAt; this.open = null; this.closed = p; this.closing++
    const sound = join(p.sound), before = this.last, seconds = sound.length / RATE
    // What it has understood while you spoke is as good as reading everything again, and it is there sooner.
    const a = p.busy.then(() => p.live).then(async l => l ? l.end() : { text: p.era === this.era ? await this.first.read(sound) : '', mark: '' }).catch(() => ({ text: p.text, mark: '' }))
    let more = p.early?.upTo === p.ended ? p.early : null
    if (!more) { p.early?.tell(null); if (this.again && p.era === this.era) more = this.read(p) }
    if (more) { const { tell } = more; void a.then(r => tell(p.era === this.era ? r : null)) }
    // The others may take their time, but you should not have to wait for them.
    const b = more ? Promise.race([more.read, a.then(() => new Promise<null>(ok => setTimeout(ok, 900 + seconds * 300, null)))]) : Promise.resolve(null)
    this.last = Promise.all([a, b, before]).then(([a, b]) => {
      this.closing--
      if (this.ended || p.era !== this.era) return
      if (more && b) this.late = 0; else if (more && ++this.late > 2) { this.late = 0; this.slow() }
      const quick = (some(a.text) ? a.text : p.text).trim(), slow = b?.text.trim() ?? '', t = some(slow) ? slow : quick, o = some(slow) ? b!.other.trim() || t : quick
      // One short word is easily misheard, and missing "stop" matters most, so every guess counts.
      const stop = [t, ...(t.split(/\s+/).length < 3 ? [p.text, o] : [])].find(x => x && this.urgent(x))
      if (stop) { this.said = { a: stop, b: stop }; return this.send() }
      if (some(t)) this.said = { a: this.joined(this.said.a, t), b: this.joined(this.said.b, o) }
      // On a slow PC the reading can take longer than your pause, and you are already saying the next thing. The pause still counts.
      if (p.silence > this.rest) return this.send()
      this.note(); this.watch()
      if (!this.closing && !this.open && this.said.a && !this.unfinished(this.said.a)) this.tell({ maybe: this.said.a, ...(this.said.b && this.said.b !== this.said.a ? { other: this.said.b } : {}) })
    })
  }
  /** It is clear already what to do, so nobody waits for the rest of the pause. If you have gone on meanwhile, this was not all of it. */
  take(text: string) { if (!this.closing && !this.open && text && this.said.a === text) this.send() }
  private send() {
    const { a, b } = this.said, after = Math.round((this.t - this.loudAt) * 100) / 100
    this.said = { a: '', b: '' }; this.note()
    if (a) this.tell({ final: a, ...(b && b !== a ? { other: b } : {}), after })
  }
}
