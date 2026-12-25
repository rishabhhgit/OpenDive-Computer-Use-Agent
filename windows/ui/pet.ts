import type { Personal } from './board.ts'
import { bubble, rgba } from './figure.ts'
import { theme, type Theme } from './look.ts'
import { again, FRESH, type Air, type Job, type Way } from './spirit.ts'

// The pet: what it can look like, how it moves, and how it is drawn. All of it is drawn with code, so there are no picture files.
// It is drawn in a square of 100 by 100, standing on the lower edge. The same as native/Pet.swift on the Mac.

type G = CanvasRenderingContext2D
type Fill = string | CanvasGradient
/** The colours of a pet: most of it, its face or belly, its marks, and the inside of its ears. `iris` is for eyes on dark fur. */
interface Coat { main: number; light: number; dark: number; inner: number; iris?: number }
export interface Species { id: string; title: string; food: string; head: [number, number]; eyes: number; coats: Coat[]; /** Its ears or gills reach out so far to the sides that it needs that much more room. */ wide: number }
const coat = (main: number, light: number, dark: number, inner: number, iris?: number): Coat => ({ main, light, dark, inner, iris })
export const SPECIES: Species[] = [
  { id: 'otter', title: 'Otter', food: '🐟', head: [64, 53], eyes: 13.5, wide: 0, coats: [coat(0x9A6B4B, 0xF0D9BC, 0x5D3C28, 0x6B4630), coat(0x6E7787, 0xE4E8EE, 0x3C4352, 0x4A5161), coat(0xC99B6A, 0xFBEBD3, 0x7E5732, 0x94683F), coat(0x5A4238, 0xD9BFA6, 0x2E1F19, 0x3C2A22)] },
  { id: 'cat', title: 'Cat', food: '🐟', head: [64, 51], eyes: 13.5, wide: 0, coats: [coat(0xF2A65A, 0xFFF1DE, 0xC46F28, 0xF7A9A0), coat(0x9BA3B0, 0xF3F5F8, 0x5E6674, 0xEFA9B4), coat(0x3B3D4A, 0x6A6D7E, 0x1D1E27, 0x8B6B7D, 0xF2D65C), coat(0xF7ECDD, 0xFFFFFF, 0x8A6A55, 0xF3B2AE, 0x63B8E8)] },
  { id: 'dog', title: 'Dog', food: '🦴', head: [62, 53], eyes: 13, wide: 2, coats: [coat(0xD9A066, 0xFFF3E0, 0x8A5A32, 0xF0A79E), coat(0xF6F1EA, 0xFFFFFF, 0x8B5E3C, 0xF0A79E), coat(0x4A4552, 0xE9DCCB, 0x262330, 0xD98F8F), coat(0x8C5B3F, 0xEBCFB2, 0x4F2F1E, 0xDE9A8E)] },
  { id: 'fox', title: 'Fox', food: '🍇', head: [66, 50], eyes: 14, wide: 0, coats: [coat(0xF0803C, 0xFFF6EC, 0x4A2A22, 0x5B3228), coat(0xF1F4F8, 0xFFFFFF, 0x9AA8B8, 0xE9B9C2), coat(0x68707F, 0xEDF0F4, 0x2B303B, 0x3A404D), coat(0xE3BF86, 0xFFF7E8, 0x7A5A38, 0x8F6D49)] },
  { id: 'bunny', title: 'Bunny', food: '🥕', head: [60, 51], eyes: 13.5, wide: 0, coats: [coat(0xFBF8F5, 0xFFFFFF, 0xC9BDB6, 0xF9B4BE), coat(0xB9A796, 0xF6EEE5, 0x7D6B5C, 0xF0A9AE), coat(0x8F98A8, 0xF1F3F6, 0x596172, 0xF0AFBD), coat(0xE9C6DC, 0xFFF6FB, 0xB283A0, 0xF78FB3)] },
  { id: 'panda', title: 'Panda', food: '🎋', head: [66, 54], eyes: 14, wide: 0, coats: [coat(0xFAFAF8, 0xFFFFFF, 0x2B2D36, 0x4A4D59), coat(0xF9EFE3, 0xFFFFFF, 0x7B4A33, 0x9A6248), coat(0xEEF3FA, 0xFFFFFF, 0x3D5A86, 0x5C7BAA), coat(0xFDEFF4, 0xFFFFFF, 0x9A5478, 0xBC7699)] },
  { id: 'penguin', title: 'Penguin', food: '🦐', head: [58, 54], eyes: 10.5, wide: 0, coats: [coat(0x3E4C6B, 0xFFFFFF, 0x232D45, 0xFFB03B), coat(0x2E3038, 0xFDFBF6, 0x17181D, 0xFF9D3B), coat(0x6C9BC4, 0xFFFFFF, 0x3F6A92, 0xFFB84D), coat(0xB77FA8, 0xFFF8FC, 0x82507A, 0xFFB24A)] },
  { id: 'axolotl', title: 'Axolotl', food: '🦐', head: [68, 47], eyes: 19, wide: 8, coats: [coat(0xFFC2CF, 0xFFE8EC, 0xF0668C, 0xF0668C), coat(0xFFE08A, 0xFFF5D1, 0xF29B3E, 0xF29B3E), coat(0xA6E6D3, 0xE2FBF3, 0x3FAE9A, 0x3FAE9A), coat(0xC9BBF7, 0xEFEAFF, 0x8468DB, 0x8468DB)] },
]
export { EXTRAS } from './pets.ts'
export const species = (id: string) => SPECIES.find(s => s.id === id)
/** What it is called, or what it is. */
export const called = (me: Personal) => me.name || `your ${species(me.pet)?.title.toLowerCase() ?? 'pet'}`

// ---------- how it moves ----------
/** Where everything is at one moment. All of it can glide from one mood to the next. */
export interface Pose {
  /** How far it hops: up is less than 0. `squash`: 1 is pressed flat, -1 is stretched. */
  y: number; squash: number
  /** How far all of it leans, and only its head, in degrees. */
  lean: number; nod: number; headX: number; headY: number
  /** 0 is closed, 1 is open. From 0.5 on `smile` its eyes laugh. */
  eye: number; smile: number; gazeX: number; gazeY: number
  /** -1 hanging, 1 up. `grin`: -1 sad, 1 happy. */
  ears: number; grin: number; open: number
  /** Its paws: 0 down, 1 up. */
  left: number; right: number; tail: number
}
/** `turn`: around itself, 1 is towards you, -1 away. `t`: seconds, for small movements such as kicking legs, and `kick` how strongly. */
export interface Moment extends Pose { turn: number; t: number; kick: number }
const REST: Pose = { y: 0, squash: 0, lean: 0, nod: 0, headX: 0, headY: 0, eye: 1, smile: 0, gazeX: 0, gazeY: 0, ears: 0, grin: 0.5, open: 0, left: 0, right: 0, tail: 0 }
const KEYS = Object.keys(REST) as (keyof Pose)[]
export const rest = (o: Partial<Moment> = {}): Moment => ({ ...REST, turn: 1, t: 0, kick: 0, ...o })

/** Something small that flies around it, such as a heart. */
interface Bit { kind: 'heart' | 'bubble' | 'spark' | 'crumb' | 'drop' | 'z' | 'bang' | 'food'; born: number; lasts: number; x: number; y: number; dx: number; dy: number; size: number; seed: number }
export type Feeling = 'idle' | 'asleep' | 'listening' | 'hearing' | 'busy' | 'swimming' | 'asking' | 'watching' | 'sad'
export type Act = 'hello' | 'dive' | 'cheer' | 'jump' | 'spin' | 'wave' | 'look' | 'yawn' | 'eat' | 'no'
const LASTS: Record<Act, number> = { dive: 0.42, hello: 1.7, cheer: 1.9, jump: 0.75, spin: 0.85, wave: 1.3, look: 1.9, yawn: 2.0, eat: 2.6, no: 0.8 }
const { sin, cos, abs, max, min, exp, hypot, PI } = Math
const any = (a: number, b: number) => a + Math.random() * (b - a), clock = () => performance.now() / 1000

/** The pet is alive: it has a mood, does things by itself, and reacts to you. */
export class Life {
  bits: Bit[] = []
  /** Called when it has something to do after a pause. */
  wakes: () => void = () => {}
  private p: Pose = { ...REST }; private late = 0; private last = 0; private act: Act | null = null; private began = 0; private blink = 0; private bored = 0; private puff = 0; private loved = -10; private stroked = 0; private strokedAt = -10; private tricks = 0
  private gaze = 0; private felt: Feeling | null = null; private changedAt = -10
  /** Seconds from one picture to the next. Short while it does something, long while it only breathes, so that it costs next to nothing. */
  pace = 1 / 30

  play(a: Act) { this.act = a; this.began = -1; this.pace = 0; this.wakes() }
  /** The next thing the agent does, and what is going on around it. */
  job: Job = 'think'; private jobAt = 0; private gasped = -10
  air: Air = FRESH
  at(j: Job) { if (j !== this.job || again(j)) { this.job = j; this.jobAt = clock() } }
  /** You said something nice. */
  love() { this.loved = clock(); this.pace = 0; this.wakes() }
  /** Something came suddenly. */
  gasp() { this.gasped = clock(); this.pace = 0; this.wakes() }
  /** A press: each time something else. */
  trick() { this.play((['jump', 'wave', 'spin', 'cheer'] as const)[this.tricks++ % 4]) }
  /** The pointer moved over it. Enough of that is stroking. */
  stroke(far: number) {
    const now = clock()
    this.stroked = (now - this.strokedAt > 0.6 ? 0 : this.stroked) + far; this.strokedAt = now
    if (this.stroked > 46) this.loved = now
    this.wakes()
  }
  private bit(kind: Bit['kind'], now: number, x: number, y: number, o: Partial<Bit> = {}) { if (this.bits.length < 60) this.bits.push({ kind, born: now, lasts: 1.5, x, y, dx: 0, dy: -20, size: 9, seed: any(0, 6.28), ...o }) }
  private every(s: number, now: number) { if (now - this.puff > s) { this.puff = now; return true } return false }

  /** The pose at a moment. `look` is the way to the pointer, `voice` how loud you are, `speed` how fast it swims. */
  pose(now: number, mood: Feeling, look: Way | null = null, voice = 0, speed: Way = { dx: 0, dy: 0 }): Moment {
    const dt = this.last === 0 ? 0 : min(0.1, max(0, now - this.last)), loved = now - this.loved < 1.4
    this.last = now
    this.bits = this.bits.filter(b => now - b.born <= b.lasts)
    // It breathes, its tail moves, and it blinks now and then.
    const g: Pose = { ...REST, squash: 0.10 * sin(now * 2.2), tail: 0.35 * sin(now * 1.9), nod: 1.5 * sin(now * 0.8), ears: 0.15 }
    let quick = 9
    if (now > this.blink + 0.13) this.blink = now + any(1.8, 5)
    if (now > this.blink) g.eye = 0
    if (look) { const far = max(1, hypot(look.dx, look.dy)), much = min(1, far / 90); g.gazeX = look.dx / far * much; g.gazeY = look.dy / far * much; g.headX = g.gazeX * 2.2; g.headY = g.gazeY * 1.6 }
    switch (mood) {
      case 'idle':
        if (!this.bored) this.bored = now + any(5, 9)
        if (now > this.bored && !this.act) { this.bored = now + any(8, 17); const all: Act[] = this.air.late || this.air.tired ? ['yawn', 'yawn', 'look'] : ['look', 'look', 'yawn', 'wave', 'jump', 'spin']; this.play(all[Math.floor(Math.random() * all.length)]) }
        if (this.air.late || this.air.tired) { g.eye = min(g.eye, 0.68); g.ears = this.air.tired ? -0.5 : -0.1; g.tail *= 0.4 }
        if (this.air.tired) { g.headY += 3; g.grin = 0.1 }
        if (this.air.offline) { g.ears = 0.8; if (!look) g.gazeY = -0.7; g.grin = -0.2 }
        break
      case 'asleep':
        Object.assign(g, { eye: 0, headY: 5, nod: 7 + 1.5 * sin(now * 1.1), ears: -0.5, squash: 0.25 + 0.16 * sin(now * 1.1), tail: 0, gazeX: 0, gazeY: 0, headX: 0, grin: 0.3 }); quick = 3
        if (this.every(1.7, now)) this.bit('z', now, 72, 24, { dx: 7, dy: -15, size: 11, lasts: 2.6 })
        break
      case 'listening': case 'hearing':
        g.ears = 1; g.nod = 7 * sin(now * 0.9); g.eye = g.eye && 1.08
        if (mood === 'hearing') { g.headY += -2.6 * voice; g.squash -= 0.5 * voice; g.nod = 5; g.open = 0.12 * voice }
        break
      case 'busy': {
        quick = 22; g.ears = 0.4; this.helps(now, g, true)
        break
      }
      case 'swimming': {
        const v = hypot(speed.dx, speed.dy)
        Object.assign(g, { lean: max(-34, min(34, speed.dx / 13)), left: 0.42 + 0.3 * sin(now * 7), right: 0.42 - 0.3 * sin(now * 7), tail: sin(now * 9) * min(1, 0.4 + v / 300), y: 2.5 * sin(now * 2.1), squash: 0.12 * sin(now * 4) - min(0.35, v / 1600), ears: -0.3 })
        // On its way it looks where it is going. Where it has arrived it helps.
        if (v < 60) this.helps(now, g, false)
        break
      }
      case 'asking':
        g.right = 0.92 + 0.08 * sin(now * 6); g.ears = 1; g.nod = -5; g.eye = g.eye && 1.1
        if (this.every(1.5, now)) this.bit('bang', now, 82, 18, { dy: -5, size: 15, lasts: 1.3 })
        break
      case 'watching': g.ears = 0.7; g.headX *= 1.7; break
      case 'sad':
        g.ears = -1; g.headY = 4; g.grin = -1; g.eye = min(g.eye, 0.78); g.tail = -0.4
        if (this.every(2.4, now)) this.bit('drop', now, 74, 26, { dx: 1, dy: 13, size: 7, lasts: 1.2 })
    }
    if (now - this.gasped < 0.9) Object.assign(g, { eye: 1.15, ears: 1.1, open: 0.3, smile: 0, squash: -0.4, left: 0.5, right: 0.5, grin: -0.2 })
    if (loved) {
      Object.assign(g, { smile: 1, ears: -0.35, nod: 6 * sin(now * 3), squash: 0.3 + 0.12 * sin(now * 14), tail: sin(now * 8), grin: 1 })
      if (this.every(0.28, now)) this.bit('heart', now, any(24, 76), 22, { dx: any(-9, 9), dy: -24, size: any(7, 11), lasts: 1.2 })
    }
    const much = 1 - exp(-dt * quick)
    for (const k of KEYS) this.p[k] += (g[k] - this.p[k]) * much
    const o: Moment = { ...this.p, turn: 1, t: now, kick: mood === 'swimming' ? 1 : 0 }
    this.perform(now, o)
    this.hurry(now, mood, g.gazeX + 3 * g.gazeY)
    // Its ears are soft and arrive a little later than the rest of it.
    const high = o.y + o.headY
    this.late += (high - this.late) * (1 - exp(-dt * 11))
    o.ears += max(-1.2, min(1.2, (high - this.late) * 0.09))
    return o
  }
  private hurry(now: number, mood: Feeling, to: number) {
    const looks = abs(to - this.gaze) > 0.02; this.gaze = to
    // Into another mood it glides, and that takes more pictures than being in it.
    if (mood !== this.felt) { this.felt = mood; this.changedAt = now }
    const lively = this.act || now - this.changedAt < 0.8 || now - this.loved < 1.4 || now - this.gasped < 1 || now - this.strokedAt < 0.6 || mood === 'swimming'
    // Looking around and yawning are slow. For those half the pictures are enough.
    const slow = this.act === 'look' || this.act === 'yawn'
    this.pace = lively ? (slow ? 1 / 30 : 0) : mood !== 'asleep' && (mood === 'busy' || mood === 'hearing' || looks || this.bits.length) ? 1 / 20 : 1 / 6
  }
  /** It does what the agent does. `paws`: they are free for it, because it stands and does not swim. */
  private helps(now: number, g: Pose, paws: boolean) {
    const ago = max(0, now - this.jobAt), jab = exp(-ago * 6)
    let left = 0, right = 0
    switch (this.job) {
      // A paw at its chin, and small bubbles as it ponders.
      case 'think': right = 0.62 + 0.04 * sin(now * 2); Object.assign(g, { nod: 7, gazeX: 0.5, gazeY: -0.8, headY: -1.5, ears: 0.2 }); if (this.every(0.9, now)) this.bit('bubble', now, 80, 26, { dx: 3, dy: -12, size: 5, lasts: 1.3 }); break
      case 'look': left = right = 0.12; Object.assign(g, { gazeX: sin(now * 1.9), headX: 2.6 * sin(now * 1.9), gazeY: 0.25, ears: 0.9 }); g.eye = g.eye && 1.08; break
      // It taps away.
      case 'type': { const beat = sin(now * 19); left = 0.24 + 0.15 * beat; right = 0.24 - 0.15 * beat; Object.assign(g, { headY: 1.5 + 0.8 * abs(beat), gazeX: 0.4 * sin(now * 1.6), gazeY: 0.75 }); break }
      case 'key': case 'click': left = 0.12; right = 0.2 + 0.7 * jab; Object.assign(g, { headY: 1.6 * jab, gazeX: 0.6, gazeY: 0.35 }); g.squash += 0.25 * jab; break
      // A paw over its eyes, to see far.
      case 'open': case 'hover': left = 0.14; right = 0.84; Object.assign(g, { headX: 4 * sin(now * 2.4), gazeX: sin(now * 2.4), gazeY: -0.1, ears: 1 }); g.eye = g.eye && 1.1; break
      case 'scroll': right = 0.45 + 0.3 * sin(now * 3.2); Object.assign(g, { gazeY: 0.85 * sin(now * 3.2), headY: 2.2 * sin(now * 3.2) }); break
      case 'drag': case 'draw': left = 0.1; right = 0.5 + 0.3 * sin(now * 3.6); Object.assign(g, { gazeX: 0.8 * cos(now * 3.6), gazeY: 0.3 + 0.4 * sin(now * 3.6), headX: 2.4 * cos(now * 3.6), tail: sin(now * 5), open: 0.1 }); break
      case 'wait': right = 0.1 + 0.1 * max(0, sin(now * 6)); Object.assign(g, { gazeX: -0.6, gazeY: 0.5, nod: 5 * sin(now * 1.1), eye: min(g.eye, 0.8), ears: 0 }); break
      case 'oops': left = right = 0.7 * exp(-ago * 1.4); Object.assign(g, { eye: 1.15, ears: 1.1 - 1.6 * min(1, ago), open: 0.3 * exp(-ago * 1.4), grin: -0.3 }); if (ago < 0.2 && this.every(1, now)) this.bit('bang', now, 82, 18, { dy: -5, size: 15, lasts: 1.1 }); break
      case 'offline': Object.assign(g, { ears: -0.8, gazeX: 0.7 * sin(now * 0.9), gazeY: -0.8, grin: -0.7 }); if (this.every(2.4, now)) this.bit('drop', now, 74, 26, { dx: 1, dy: 13, size: 7, lasts: 1.2 })
    }
    if (paws) { g.left = left; g.right = right }
  }
  /** The one thing it is doing right now, on top of its mood. */
  private perform(now: number, o: Moment) {
    const a = this.act
    if (!a) return
    const fresh = this.began < 0
    if (fresh) this.began = now
    const long = LASTS[a], u = (now - this.began) / long
    if (u >= 1) { this.act = null; return }
    /** Rises to 1 and goes back to 0 in this part of the time. */
    const hump = (from: number, to: number) => (u <= from || u >= to ? 0 : sin(PI * (u - from) / (to - from)))
    /** 0 to 1 in this part, softly. */
    const ramp = (from: number, to: number) => { const x = max(0, min(1, (u - from) / (to - from))); return x * x * (3 - 2 * x) }
    const hop = (from: number, to: number, high: number) => { const gap = to - from; o.y -= high * hump(from, to); o.squash += 0.9 * hump(from - gap * 0.22, from + gap * 0.1) + 0.8 * hump(to - gap * 0.06, to + gap * 0.3) - 0.55 * hump(from, from + gap * 0.7) }
    switch (a) {
      case 'hello': {
        // It comes up from below, a little too far, and waves.
        const x = min(1, u / 0.3) - 1, up = ramp(0.3, 0.4) * (1 - ramp(0.88, 1))
        o.y += 70 * -(x * x * (2.6 * x + 1.6)); o.right = max(o.right, up * (0.86 + 0.14 * sin(now * 15))); o.nod += 5 * up; o.smile = max(o.smile, up)
        break
      }
      // A small hop, and down it goes.
      case 'dive': o.y += -9 * hump(0, 0.45) + 110 * ramp(0.32, 1); o.left = 1; o.right = 1; o.smile = 1; break
      case 'cheer': {
        hop(0.04, 0.38, 24); hop(0.46, 0.80, 24)
        const up = ramp(0, 0.1) * (1 - ramp(0.86, 1))
        o.left = max(o.left, up); o.right = max(o.right, up); o.smile = max(o.smile, up); o.grin = 1; o.open = max(o.open, 0.55 * up); o.tail = sin(now * 14)
        if (fresh) for (let i = 0; i < 9; i++) { const w = i / 9 * 6.28; this.bit(i % 3 ? 'spark' : 'heart', now, 50 + 20 * cos(w), 34 + 16 * sin(w), { dx: 40 * cos(w), dy: 34 * sin(w) - 14, size: any(6, 10), lasts: 1.1 }) }
        break
      }
      case 'jump': hop(0.08, 0.82, 27); o.smile = max(o.smile, hump(0.05, 0.95) > 0.3 ? 1 : 0); break
      case 'spin': hop(0.1, 0.8, 13); o.turn = cos(2 * PI * ramp(0.08, 0.85)); o.smile = 1; break
      case 'wave': { const up = ramp(0, 0.16) * (1 - ramp(0.84, 1)); o.right = max(o.right, up * (0.86 + 0.14 * sin(now * 15))); o.nod += 6 * up; o.smile = max(o.smile, up); break }
      case 'look': { const s = -hump(0.02, 0.46) + hump(0.5, 0.96); o.gazeX = s; o.headX += 4 * s; o.nod += 5 * s; o.gazeY = -0.2; break }
      case 'yawn': { const y = hump(0.08, 0.85); o.open = max(o.open, 0.95 * y); o.headY -= 3 * y; o.squash -= 0.4 * y; if (y > 0.25) { o.eye = 0; o.smile = 0 } o.left = max(o.left, 0.62 * y); o.ears -= 0.7 * y; break }
      case 'eat':
        if (fresh) this.bit('food', now, 50, -14, { dy: 0, size: 17, lasts: long * 0.27 })
        o.gazeX = 0; o.gazeY = u < 0.27 ? -1 : 0; o.headY -= 2.5 * hump(0, 0.3)
        o.open = max(o.open, u < 0.27 ? ramp(0.05, 0.2) * 0.95 : 0.34 * abs(sin(now * 13)) * (1 - ramp(0.72, 0.8)))
        if (u > 0.29) { o.smile = max(o.smile, u > 0.7 ? 1 : 0); o.squash += 0.12 * sin(now * 13) }
        if (u > 0.29 && u < 0.7 && this.every(0.13, now)) this.bit('crumb', now, 50 + any(-5, 5), 56, { dx: any(-14, 14), dy: 16, size: any(1.6, 3), lasts: 0.6 })
        if (u > 0.76 && this.every(0.3, now)) this.bit('heart', now, any(26, 74), 20, { dx: any(-8, 8), dy: -24, size: 9, lasts: 1.2 })
        break
      case 'no': o.headX += 5 * sin(u * 6 * PI) * (1 - u); o.ears -= 0.6 * hump(0, 1)
    }
  }
}

// ---------- how it is drawn ----------
const hexed = (s: string) => parseInt(s.slice(1), 16)
const mix = (a: number, b: number, t: number, alpha = 1) => `rgba(${[16, 8, 0].map(s => Math.round((a >> s & 255) * (1 - t) + (b >> s & 255) * t)).join(',')},${alpha})`
const oval = (x: number, y: number, w: number, h: number) => { const p = new Path2D(); p.ellipse(x, y, abs(w / 2), abs(h / 2), 0, 0, 2 * PI); return p }
/** Rounder than an ellipse at its corners, like a cheek. */
function plump(x: number, y: number, w: number, h: number, k = 0.64) {
  const a = w / 2, b = h / 2, i = a * k, j = b * k, p = new Path2D()
  p.moveTo(x, y - b); p.bezierCurveTo(x + i, y - b, x + a, y - j, x + a, y); p.bezierCurveTo(x + a, y + j, x + i, y + b, x, y + b); p.bezierCurveTo(x - i, y + b, x - a, y + j, x - a, y); p.bezierCurveTo(x - a, y - j, x - i, y - b, x, y - b); p.closePath()
  return p
}
function points(xy: [number, number][], round: number) {
  const p = new Path2D(), n = xy.length
  p.moveTo((xy[n - 1][0] + xy[0][0]) / 2, (xy[n - 1][1] + xy[0][1]) / 2)
  for (let i = 0; i < n; i++) p.arcTo(...xy[i], ...xy[(i + 1) % n], round)
  p.closePath()
  return p
}
type P = [number, number]
const curve = (from: P, by: P, to: P) => { const p = new Path2D(); p.moveTo(...from); p.quadraticCurveTo(...by, ...to); return p }
const cubic = (a: P, b: P, c: P, d: P) => { const p = new Path2D(); p.moveTo(...a); p.bezierCurveTo(...b, ...c, ...d); return p }
/** The end of a cubic curve, from `t` on. */
function rear(a: P, b: P, c: P, d: P, t: number) { const m = (p: P, q: P): P => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], ab = m(a, b), bc = m(b, c), cd = m(c, d), abc = m(ab, bc), bcd = m(bc, cd); return cubic(m(abc, bcd), bcd, cd, d) }
/** A curve with one bend as one with two. */
const bent = (a: P, b: P, c: P): [P, P, P, P] => [a, [a[0] + (b[0] - a[0]) * 2 / 3, a[1] + (b[1] - a[1]) * 2 / 3], [c[0] + (b[0] - c[0]) * 2 / 3, c[1] + (b[1] - c[1]) * 2 / 3], c]
function heart(x: number, y: number, s: number) { const p = new Path2D(); p.moveTo(x, y + s * 0.42); p.bezierCurveTo(x - s * 0.78, y - s * 0.12, x - s * 0.36, y - s * 0.66, x, y - s * 0.22); p.bezierCurveTo(x + s * 0.36, y - s * 0.66, x + s * 0.78, y - s * 0.12, x, y + s * 0.42); return p }
const shape = (f: (p: Path2D) => void) => { const p = new Path2D(); f(p); return p }

const fill = (g: G, p: Path2D, c: Fill) => { g.fillStyle = c; g.fill(p) }
const stroke = (g: G, p: Path2D, c: Fill, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.stroke(p) }
const spread = (s: CanvasGradient, c: string[]) => { c.forEach((x, i) => s.addColorStop(c.length < 2 ? 0 : i / (c.length - 1), x)); return s }
const lin = (g: G, c: string[], x: number, y: number, x2: number, y2: number) => spread(g.createLinearGradient(x, y, x2, y2), c)
const rad = (g: G, c: string[], x: number, y: number, r0: number, r1: number) => spread(g.createRadialGradient(x, y, r0, x, y, r1), c)
const SIDES = [-1, 1]
/** Draws with a coordinate system of its own. */
const within = (g: G, f: () => void) => { g.save(); f(); g.restore() }
const turn = (g: G, deg: number) => g.rotate(deg * PI / 180)
const white = (a: number) => `rgba(255,255,255,${a})`, black = (a: number) => `rgba(0,0,0,${a})`

export class Portrait {
  readonly me: Personal; readonly theme: Theme; readonly dark: boolean
  private s: Species; private k: Coat; private line: string; private light: number[]
  constructor(me: Personal) {
    this.me = me; this.theme = theme(me.theme); this.dark = me.glass === 'dark'; this.s = species(me.pet) ?? SPECIES[0]; this.k = this.s.coats[min(me.coat, 3)]; this.light = this.theme.light.map(hexed)
    this.line = mix(this.k.dark, 0, 0.25, 0.42)
  }
  /** Fur with light from the upper left. */
  private fur(g: G, hex: number, x: number, y: number, w: number, h: number) { const s = g.createRadialGradient(x - w * 0.16, y - h * 0.30, 0, x - w * 0.16, y - h * 0.30, max(w, h) * 0.80); s.addColorStop(0, mix(hex, 0xFFFFFF, 0.34)); s.addColorStop(0.48, rgba(hex)); s.addColorStop(1, mix(hex, 0x10102A, 0.30)); return s }

  /** `diving`: it wears its mask for work. */
  draw(g: G, p: Moment, diving = false) {
    const { me, s } = this
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'
    // On the ground it leans from its feet. In the water it turns around its middle.
    const hub = p.kick > 0 ? 60 : 95
    g.translate(50, hub + p.y); turn(g, p.lean); g.translate(0, 95 - hub)
    g.scale((1 + p.squash * 0.10) * (abs(p.turn) < 0.06 ? 0.06 : p.turn), 1 - p.squash * 0.11); g.translate(-50, -95)
    this.tail(g, p); this.body(g, p)
    const x = 50 + p.headX, y = 66 + p.headY
    // The head throws a soft shadow on the body.
    fill(g, oval(x, y, 40, 13), rad(g, [black(0.28), black(0)], x, y, 0, 20))
    if (me.extra === 'scarf') this.knot(g, p)
    within(g, () => {
      g.translate(x, 64 + p.headY); turn(g, p.nod); g.translate(-50, -64)
      this.ears(g, p); this.head(g); this.face(g, p); this.wear(g, diving || me.extra === 'mask' ? 'mask' : me.extra)
      if (diving && !['mask', 'scarf', 'bow', 'glasses', 'none'].includes(me.extra)) this.wear(g, me.extra)
    })
    if (me.extra === 'bow') this.bow(g)
    this.paws(g, p, s.id === 'panda' || s.id === 'penguin')
    g.restore()
  }
  private body(g: G, p: Moment) {
    const { k, s } = this, panda = s.id === 'panda', bird = s.id === 'penguin'
    for (const d of SIDES) { const lift = p.kick * 4 * sin(p.t * 11 + d * 1.5); fill(g, oval(50 + d * 10, 93.5 - lift, 15, 9), this.fur(g, bird ? k.inner : panda ? k.dark : k.main, 50 + d * 10, 93.5, 15, 9)) }
    const b = plump(50, 78, 41, 35)
    fill(g, b, this.fur(g, k.main, 50, 78, 41, 35))
    if (panda) within(g, () => { g.clip(b); fill(g, oval(50, 66, 46, 20), rgba(k.dark)) })
    fill(g, plump(50, 81, bird ? 31 : 25, 25), lin(g, [rgba(k.light), mix(k.light, k.main, 0.28)], 50, 66, 50, 95))
    stroke(g, b, this.line, 0.9)
  }
  private paws(g: G, p: Moment, dark: boolean) {
    const { k } = this
    for (const [s, up] of [[-1, p.left], [1, p.right]]) within(g, () => {
      const u = max(0, min(1.1, up)), long = 16 + 6 * u, a = plump(0, long / 2 - 2, 9.5, long, 0.6)
      g.translate(50 + s * (16.5 + 5 * u), 71 - 3 * u); turn(g, s * (12 - 158 * u))
      fill(g, a, lin(g, [rgba(dark ? k.dark : k.main), dark ? mix(k.dark, 0xFFFFFF, 0.12) : mix(k.main, 0xFFFFFF, 0.24)], 0, 0, 0, long)); stroke(g, a, this.line, 0.9)
    })
  }
  private tail(g: G, p: Moment) {
    const { k, line } = this
    within(g, () => {
      g.translate(63, 87); turn(g, p.tail * 16); g.translate(-63, -87)
      switch (this.s.id) {
        case 'otter': { const t = shape(q => { q.moveTo(58, 80); q.bezierCurveTo(74, 80, 86, 78, 97, 70); q.bezierCurveTo(94, 88, 76, 97, 58, 95); q.closePath() }); fill(g, t, this.fur(g, k.main, 78, 82, 40, 20)); stroke(g, t, line, 0.9); break }
        case 'cat': { const t: [P, P, P, P] = [[62, 89], [92, 93], [74, 66], [89, 59]]; stroke(g, cubic(...t), line, 8.8); stroke(g, cubic(...t), rgba(k.main), 7.2); stroke(g, rear(...t, 0.8), rgba(k.dark), 7.2); break }
        case 'dog': { const t = bent([64, 84], [86, 84], [82, 64]); stroke(g, cubic(...t), line, 10.8); stroke(g, cubic(...t), rgba(k.main), 9.2); stroke(g, rear(...t, 0.7), rgba(k.light), 7); break }
        case 'fox': {
          g.translate(62, 88); turn(g, 46)
          const t = shape(q => { q.moveTo(0, 0); q.bezierCurveTo(-22, -12, -14, -38, 2, -46); q.bezierCurveTo(18, -36, 20, -10, 0, 0); q.closePath() })
          fill(g, t, this.fur(g, k.main, 0, -22, 26, 44)); within(g, () => { g.clip(t); fill(g, oval(2, -45, 30, 26), rgba(k.light)) }); stroke(g, t, line, 0.9)
          break
        }
        case 'bunny': fill(g, oval(70, 85, 15, 14), this.fur(g, k.light, 70, 85, 15, 14)); stroke(g, oval(70, 85, 15, 14), line, 0.9); break
        case 'panda': fill(g, oval(69, 87, 10, 9), this.fur(g, k.dark, 69, 87, 10, 9)); break
        case 'axolotl': { const t = shape(q => { q.moveTo(58, 84); q.bezierCurveTo(72, 66, 90, 64, 95, 76); q.bezierCurveTo(90, 92, 74, 99, 58, 94); q.closePath() }); fill(g, t, lin(g, [rgba(k.main), rgba(k.dark, 0.85)], 60, 84, 96, 78)); stroke(g, t, line, 0.9) }
      }
    })
  }
  private head(g: G) {
    const { k, me } = this, [w, h] = this.s.head, skull = plump(50, 42, w, h)
    fill(g, skull, this.fur(g, k.main, 50, 42, w, h))
    within(g, () => {
      g.clip(skull)
      const light = lin(g, [rgba(k.light), mix(k.light, k.main, 0.22)], 50, 34, 50, 70)
      switch (this.s.id) {
        case 'otter': fill(g, plump(50, 57, 50, 34), light); break
        case 'cat':
          for (const x of [-7, 0, 7]) stroke(g, curve([50 + x, 14], [50 + x * 0.9, 19], [50 + x * 0.8, x ? 22.5 : 25]), rgba(k.dark, 0.75), 2.6)
          for (const s of SIDES) for (const y of [40, 47]) stroke(g, curve([50 + s * 34, y], [50 + s * 30, y + 0.5], [50 + s * 26.5, y + 1.5]), rgba(k.dark, 0.6), 2.2)
          fill(g, plump(50, 56, 26, 15), light); break
        case 'dog':
          if (me.coat === 1) fill(g, oval(65, 38, 25, 29), rgba(k.dark))
          if (me.coat === 0 || me.coat === 2) for (const s of SIDES) fill(g, oval(50 + s * 12, 30, 7, 4.6), rgba(k.light, 0.95))
          fill(g, plump(50, 57, 34, 24), light); if (me.coat !== 1) fill(g, oval(50, 40, 9, 26), light)
          break
        case 'fox': for (const s of SIDES) fill(g, shape(q => { q.moveTo(50 - s, 49); q.quadraticCurveTo(50 + s * 22, 52, 50 + s * 36, 40); q.lineTo(50 + s * 36, 72); q.lineTo(50 - s, 72); q.closePath() }), light); break
        case 'bunny': fill(g, plump(50, 56, 24, 15), light); break
        case 'panda': for (const s of SIDES) within(g, () => { g.translate(50 + s * 14.5, 44); turn(g, s * -24); fill(g, plump(0, 0, 17, 21), rgba(k.dark)) }); break
        case 'penguin': for (const q of [oval(40.5, 42, 25, 28), oval(59.5, 42, 25, 28), plump(50, 54, 40, 26)]) fill(g, q, rgba(k.light)); break
        case 'axolotl': for (const [x, y] of [[27, 32], [31, 27.5], [73, 32], [69, 27.5], [36, 24.5]]) fill(g, oval(x, y, 2.4, 2.2), rgba(k.dark, 0.4))
      }
      // Light from below, and a soft gloss on its forehead.
      fill(g, oval(50, 70, w * 1.1, 22), rad(g, [rgba(this.light[0], 0.13), rgba(this.light[0], 0)], 50, 72, 0, 24)); fill(g, oval(39, 25, 34, 17), rad(g, [white(0.42), white(0)], 39, 24, 0, 15))
    })
    stroke(g, skull, this.line, 0.9)
  }
  private ears(g: G, p: Moment) {
    const { k, line } = this, up = max(-1.4, min(1.6, p.ears)), id = this.s.id
    for (const s of SIDES) within(g, () => {
      /** Turns this ear around the place where it is fixed. More than 0 is outwards. */
      const fix = (x: number, y: number, by: number) => { g.translate(50 + s * x, y); turn(g, s * by); g.scale(s, 1) }
      if (id === 'otter') { fix(26, 26, -up * 8); fill(g, oval(1, -1, 14, 14), this.fur(g, k.main, 1, -1, 14, 14)); fill(g, oval(1, 0, 7.5, 8), rgba(k.inner)); stroke(g, oval(1, -1, 14, 14), line, 0.9) }
      if (id === 'cat') { fix(20, 25, 10 - up * 12); const e = points([[-11, 5], [3, -22], [13, 8]], 3.2); fill(g, e, this.fur(g, k.main, 2, -6, 24, 28)); fill(g, points([[-5, 3], [2.6, -13], [8.4, 5]], 2), rgba(k.inner)); stroke(g, e, line, 0.9) }
      if (id === 'fox') {
        fix(21, 25, 12 - up * 12); const e = points([[-13, 6], [4, -25], [14, 9]], 3)
        fill(g, e, this.fur(g, k.main, 2, -8, 26, 32)); within(g, () => { g.clip(e); g.fillStyle = rgba(k.dark); g.fillRect(-20, -30, 40, 15) }); fill(g, points([[-6, 4], [3, -14], [9, 6]], 2), rgba(k.inner)); stroke(g, e, line, 0.9)
      }
      if (id === 'bunny') { fix(12, 23, 12 - up * 10 + max(0, -up) * 46); fill(g, plump(0, -13, 14, 31, 0.6), this.fur(g, k.main, 0, -13, 14, 31)); fill(g, plump(0, -12, 7, 22, 0.6), rgba(k.inner)); stroke(g, plump(0, -13, 14, 31, 0.6), line, 0.9) }
      if (id === 'panda') { fix(25, 20, -up * 8); fill(g, oval(0, 0, 20, 20), this.fur(g, k.dark, 0, 0, 20, 20)); fill(g, oval(0, 1.5, 9.5, 10), rgba(k.inner)) }
      if (id === 'axolotl') [-34, -2, 30].forEach((a, i) => within(g, () => {
        g.translate(50 + s * 31, 32 + i * 8.5); g.scale(s, 1); turn(g, a - up * 11 + 4 * sin(p.t * 2 + i))
        for (let n = 0; n < 4; n++) { const x = 5 + n * 4; for (const q of SIDES) stroke(g, curve([x - 2, 0], [x, q * 2.5], [x + 2.5, q * 5.5]), rgba(k.dark), 2) }
        stroke(g, curve([-4, 0], [8, -1], [19, 0]), mix(k.dark, k.main, 0.35), 4.2)
      }))
      if (id === 'penguin' && s > 0) for (const [x, y] of [[-5, 7], [0, 4.5], [5, 7]]) stroke(g, curve([50 + x * 0.4, 17], [50 + x * 0.7, 11], [50 + x, y - up * 1.5]), rgba(k.main), 3)
    })
  }
  private face(g: G, p: Moment) {
    const { k, me } = this, id = this.s.id, INK = 0x20151A, ink = rgba(INK), gx = p.gazeX * 2, gy = p.gazeY * 1.7, e = this.s.eyes
    // A dog's ears hang in front of its head.
    if (id === 'dog') for (const s of SIDES) within(g, () => { g.translate(50 + s * 25, 22); turn(g, s * (-16 - max(-1.2, min(1.6, p.ears)) * 20)); g.scale(s, 1); const f = plump(4, 14, 17, 33, 0.6); fill(g, f, this.fur(g, me.coat === 0 ? 0xB8793F : k.dark, 4, 14, 17, 33)); stroke(g, f, this.line, 0.9) })
    // Cheeks.
    const blush = 0.34 + 0.4 * max(0, min(1, p.smile))
    for (const s of SIDES) { const x = 50 + s * (e + 9.5) + gx * 0.5; fill(g, oval(x, 53, 13, 8), rad(g, [rgba(0xFF6F91, blush), rgba(0xFF6F91, 0)], x, 53, 0, 6.5)) }
    // Whiskers.
    if (['otter', 'cat', 'fox', 'bunny'].includes(id)) for (const s of SIDES) [52, 55.5].forEach((y, i) => stroke(g, curve([50 + s * 21, y], [50 + s * 28, y + i * 0.8 - 0.8], [50 + s * 35, y + i * 3 - 1.6 - p.grin]), id === 'otter' ? rgba(k.dark, 0.55) : white(0.75), 0.9))
    // Eyes. Closed ones have to be seen on dark fur too.
    const lid = id === 'panda' ? '#fff' : k.iris !== undefined && me.coat === 2 ? rgba(k.iris) : ink
    for (const s of SIDES) {
      const x = 50 + s * e + gx, y = (id === 'axolotl' ? 41 : 43) + gy
      if (p.smile > 0.5) { stroke(g, curve([x - 5, y + 2.4], [x, y - 5.6], [x + 5, y + 2.4]), lid, 2.7); continue }
      if (p.eye < 0.16) { stroke(g, curve([x - 4.8, y], [x, y + 4], [x + 4.8, y]), lid, 2.4); continue }
      const w = id === 'axolotl' || id === 'penguin' ? 8.4 : 9.8, h = (id === 'axolotl' ? 8.8 : 11.8) * p.eye
      if (k.iris !== undefined) { fill(g, oval(x, y, w + 1.6, h + 1), rad(g, [mix(k.iris, 0xFFFFFF, 0.4), rgba(k.iris)], x, y + 2, 0, 7)); fill(g, oval(x, y, w * 0.62, h * 0.86), ink) }
      else { if (id === 'panda') fill(g, oval(x, y, w + 1.8, h + 1.8), white(0.22)); fill(g, oval(x, y, w, h), rad(g, [rgba(0x5A3B33), ink], x, y + h * 0.36, 0, 6.5)) }
      fill(g, oval(x - 1.8 - gx * 0.2, y - h * 0.22, 3.9, 3.9 * min(1, p.eye)), '#fff'); fill(g, oval(x + 1.9, y + h * 0.22, 1.9, 1.9 * min(1, p.eye)), white(0.85))
    }
    // Nose and mouth.
    const x = 50 + gx * 0.8, y = 49.5 + gy * 0.7, open = max(0, min(1, p.open))
    if (id === 'penguin') {
      fill(g, points([[x - 5.5, y + 2], [x, y + 6 + 7 * open], [x + 5.5, y + 2]], 1.4), mix(k.inner, 0, 0.25)); fill(g, points([[x - 7, y + 1.5], [x, y - 4], [x + 7, y + 1.5], [x, y + 5.5]], 1.6), this.fur(g, k.inner, x, y, 12, 9))
      return
    }
    const my = id === 'axolotl' ? y - 1 : y + 3.4, night = id === 'cat' && me.coat === 2
    if (open > 0.08) {
      const m = shape(q => { q.moveTo(x - 5.4, my); q.quadraticCurveTo(x, my + 1.6, x + 5.4, my); q.bezierCurveTo(x + 5, my + 15 * open, x - 5, my + 15 * open, x - 5.4, my) })
      fill(g, m, rgba(0x7A2233)); within(g, () => { g.clip(m); fill(g, oval(x, my + 11.5 * open + 1, 7.5, 7), rgba(0xFF8FA3)) })
    } else if (p.grin < -0.2) stroke(g, curve([x - 4.6, my + 5], [x, my + 0.6], [x + 4.6, my + 5]), night ? rgba(k.light, 0.85) : ink, 1.7)
    else if (id === 'axolotl') stroke(g, curve([x - 9, my], [x, my + 4 + 3 * p.grin], [x + 9, my]), mix(k.dark, 0x3A1020, 0.55), 1.9)
    else {
      const deep = 2.6 + 2 * max(0, p.grin)
      stroke(g, shape(m => { m.moveTo(x, y + 1); m.lineTo(x, my + 0.4); m.moveTo(x - 6, my + 0.6); m.quadraticCurveTo(x - 3, my + deep + 1.6, x, my + 0.4); m.quadraticCurveTo(x + 3, my + deep + 1.6, x + 6, my + 0.6) }), night ? rgba(k.light, 0.85) : rgba(INK, 0.9), 1.6)
      if (id === 'bunny') { fill(g, shape(q => q.roundRect(x - 2.3, my + 2, 4.6, 4.2, 1.2)), '#fff'); stroke(g, curve([x, my + 2.2], [x, my + 4], [x, my + 6]), rgba(k.dark, 0.6), 0.6) }
    }
    if (id !== 'axolotl') {
      const big = id === 'otter' || id === 'dog' || id === 'panda'
      fill(g, big ? plump(x, y - 0.6, 8.8, 6) : plump(x, y, 6, 4.4), id === 'cat' || id === 'bunny' ? mix(k.inner, 0x7A2038, 0.25) : ink); fill(g, oval(x - 1.4, y - (big ? 2 : 1), 2.6, 1.3), white(0.55))
    }
  }

  // ---------- what it wears ----------
  private wear(g: G, what: string) {
    const [w, hh] = this.s.head, e = this.s.eyes, top = 42 - hh / 2, [a, b] = this.theme.light, cloth = b
    switch (what) {
      case 'mask': {
        const x = 50 - e - 10.5, wide = 2 * e + 21, glass = shape(q => q.roundRect(x, 32, wide, 21.5, 9.5))
        for (const s of SIDES) stroke(g, curve([50 + s * (e + 10), 42], [50 + s * (w / 2 - 3), 40.5], [50 + s * (w / 2 - 0.5), 38]), rgba(0x1C2230), 4.4)
        // The snorkel.
        const t: [P, P, P, P] = [[50 + w / 2 + 1, 56], [50 + w / 2 + 9, 46], [50 + w / 2 + 3, 24], [50 + w / 2 + 3, 2]]
        stroke(g, cubic(...t), black(0.35), 6.6); stroke(g, cubic(...t), cloth, 5.2); stroke(g, rear(...t, 0.8), rgba(0xFFB03B), 5.2)
        fill(g, glass, lin(g, [rgba(0xBFF1FF, 0.42), rgba(0x5AC8FF, 0.16)], x, 32, x + wide, 53.5))
        within(g, () => { g.clip(glass); for (const [q, thick] of [[x + 9, 4], [x + 15.5, 1.8]]) stroke(g, curve([q + 6, 30], [q, 42], [q - 6, 55]), white(0.42), thick) })
        stroke(g, glass, black(0.35), 4.6); stroke(g, glass, cloth, 3.2)
        stroke(g, shape(q => { q.moveTo(x - 1, 42.8); q.lineTo(x - 1, 41.4); q.arcTo(x - 1, 31, x + 9.4, 31, 10.4); q.lineTo(x + wide * 0.62, 31) }), white(0.5), 0.9)
        break
      }
      case 'glasses':
        for (const s of SIDES) { const o = oval(50 + s * e, 43, 19, 18); fill(g, o, white(0.14)); stroke(g, o, rgba(0x2A2D38), 2.2); stroke(g, curve([50 + s * (e + 9.5), 42], [50 + s * (e + 13), 40], [50 + s * (w / 2 - 1), 39]), rgba(0x2A2D38), 2) }
        stroke(g, curve([50 - e + 9, 42], [50, 38.5], [50 + e - 9, 42]), rgba(0x2A2D38), 2.2)
        break
      case 'phones': {
        const band = shape(q => q.arc(50, 42, w / 2 + 1, 188 * PI / 180, 352 * PI / 180))
        stroke(g, band, black(0.3), 6.4); stroke(g, band, rgba(0xF4F6FA), 4.8)
        for (const s of SIDES) { const o = plump(50 + s * (w / 2 + 0.5), 44, 11.5, 20); fill(g, o, cloth); stroke(g, o, black(0.3), 0.9); fill(g, plump(50 + s * (w / 2 + 2.4), 41, 3, 9), white(0.4)) }
        break
      }
      case 'flower': {
        const x = 50 + w * 0.36, y = top + 9
        for (let i = 0; i < 5; i++) { const q = i / 5 * 2 * PI - PI / 2; fill(g, oval(x + 5.2 * cos(q), y + 5.2 * sin(q), 8, 8), rgba(i % 2 ? 0xFFB4D0 : 0xFF9CC2)) }
        fill(g, oval(x, y, 6.6, 6.6), rgba(0xFFD45E)); fill(g, oval(x - 1, y - 1, 2.4, 2), white(0.6))
        break
      }
      case 'party': within(g, () => {
        g.translate(55, top + 3.5); turn(g, 11)
        const cone = points([[-10.5, 2], [0, -21], [10.5, 2]], 1.6)
        fill(g, cone, lin(g, [a, b], -8, -16, 9, 2)); within(g, () => { g.clip(cone); for (const y of [-3, -10, -16]) stroke(g, curve([-12, y + 2.5], [0, y + 3], [12, y - 2.5]), white(0.75), 2) })
        stroke(g, cone, black(0.22), 0.9); fill(g, oval(0, -20, 7, 7), rgba(0xFFD45E))
      }); break
      case 'crown': {
        const y = top + 4.5, crown = points([[34, y], [32, y - 14], [41, y - 6.5], [50, y - 17], [59, y - 6.5], [68, y - 14], [66, y]], 0.9)
        fill(g, crown, lin(g, [rgba(0xFFE69A), rgba(0xF2AE2E)], 40, y - 16, 60, y)); stroke(g, crown, rgba(0x9A6410, 0.6), 0.9)
        for (const [x, t] of [[41, rgba(0xFF6B8B)], [50, b], [59, rgba(0x59D6A5)]] as [number, string][]) fill(g, oval(x, y - 3.6, 4, 4), t)
      }
    }
  }
  private knot(g: G, p: Moment) {
    const [a, cloth] = this.theme.light, end = shape(q => { q.moveTo(57, 69); q.lineTo(68 - p.lean * 0.15, 86); q.lineTo(59 - p.lean * 0.15, 89); q.lineTo(52, 71); q.closePath() }), around = plump(50, 68, 43, 12)
    fill(g, end, cloth); stroke(g, end, black(0.25), 0.9); fill(g, around, lin(g, [a, cloth], 30, 62, 66, 76))
    within(g, () => { g.clip(around); for (let x = 30; x <= 72; x += 7) stroke(g, curve([x, 62], [x + 1, 68], [x - 1, 75]), white(0.32), 2) })
    stroke(g, around, black(0.25), 0.9)
  }
  private bow(g: G) {
    const [a, cloth] = this.theme.light, y = 70
    for (const s of SIDES) { const b = points([[50 + s, y], [50 + s * 13, y - 7], [50 + s * 13, y + 7]], 2); fill(g, b, lin(g, [a, cloth], 50, y - 7, 50, y + 7)); stroke(g, b, black(0.28), 0.9) }
    fill(g, plump(50, y, 6.5, 7.5), cloth); stroke(g, plump(50, y, 6.5, 7.5), black(0.3), 0.9)
  }

  // ---------- what flies around ----------
  flying(g: G, bits: Bit[], now: number) {
    const { theme: t } = this
    for (const b of bits) within(g, () => {
      const age = now - b.born, u = max(0, min(1, age / b.lasts)), x = b.x + b.dx * age + sin(age * 4 + b.seed) * 1.6, y = b.y + b.dy * age
      g.globalAlpha *= min(1, u * 8) * (1 - max(0, (u - 0.55) / 0.45)); g.lineCap = 'round'; g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'
      switch (b.kind) {
        case 'heart': { const s = b.size * (0.5 + 0.5 * min(1, u * 5)); fill(g, heart(x, y, s), lin(g, [rgba(0xFF9DB8), rgba(0xFF4F7B)], x, y - s * 0.5, x, y + s * 0.5)); break }
        case 'bubble': bubble(g, x, y, b.size * (0.6 + 0.6 * u)); break
        case 'spark': {
          const s = b.size * (1 - 0.5 * u) * 0.62
          g.translate(x, y + 24 * age * age); turn(g, age * 160 + b.seed * 57)
          fill(g, shape(q => { q.moveTo(s, 0); for (let i = 1; i <= 4; i++) q.quadraticCurveTo(0, 0, s * cos(i * PI / 2), s * sin(i * PI / 2)) }), [t.light[0], t.light[2], '#FFE08A'][Math.floor(b.seed * 10) % 3])
          break
        }
        case 'crumb': fill(g, oval(x, y + 30 * age * age, b.size, b.size), rgba(0xE9C08A)); break
        case 'drop': fill(g, shape(q => { q.moveTo(x, y - b.size * 0.7); q.quadraticCurveTo(x + b.size * 0.9, y + b.size * 0.4, x, y + b.size * 0.5); q.quadraticCurveTo(x - b.size * 0.9, y + b.size * 0.4, x, y - b.size * 0.7) }), rgba(0x8FD8FF)); break
        case 'z': { const s = b.size * (0.7 + 0.5 * u) * 0.26; stroke(g, shape(q => { q.moveTo(x - s, y - s); q.lineTo(x + s, y - s); q.lineTo(x - s, y + s); q.lineTo(x + s, y + s) }), this.dark ? '#fff' : t.bold[0], s * 0.62); break }
        case 'bang': g.font = `900 ${b.size}px "Segoe UI Variable Display", "Segoe UI", system-ui`; g.fillStyle = this.dark ? '#FFC254' : '#E57A00'; g.fillText('!', b.x, b.y - 3 * sin(PI * min(1, u * 3))); break
        case 'food': g.globalAlpha = 1; g.font = `${b.size}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`; g.fillStyle = '#000'; g.fillText(this.s.food, b.x, b.y + 72 * u * u)
      }
    })
  }

  /** Its head and shoulders in a round window, 54 by 54. Above the middle its ears may stick out; below, the rim holds it. */
  window(g: G, p: Moment) {
    const { theme: t, dark } = this, hole = oval(27, 27, 44, 44), l0 = this.light[0], deep = dark ? t.deep : t.light[1], b0 = hexed(t.bold[0])
    fill(g, hole, lin(g, [rgba(l0, 0.78), rgba(this.light[1], 0.62), deep], 27, 3, 27, 56))
    // The rim throws its shadow into the window.
    within(g, () => { g.clip(hole); stroke(g, oval(27, 27, 46, 46), black(0.16), 5) })
    within(g, () => {
      g.clip(shape(q => { q.rect(-20, -20, 94, 47); q.addPath(hole) }))
      const k = 0.56 * (this.s.id === 'axolotl' ? 0.88 : 1)
      g.translate(27 - 50 * k, 26.5 - 42 * k); g.scale(k, k); this.draw(g, p)
    })
    // The glass in front.
    within(g, () => {
      g.clip(hole); g.lineCap = 'round'
      fill(g, oval(27, 43, 40, 26), lin(g, [rgba(l0, 0), rgba(l0, 0.26)], 27, 34, 27, 50)); stroke(g, shape(q => q.arc(27, 27, 18.6, 188 * PI / 180, 238 * PI / 180)), white(0.62), 2); fill(g, oval(21.1, 8.8, 3, 2.4), white(0.62))
    })
    within(g, () => { g.beginPath(); g.rect(0, 27, 54, 27); g.clip(); stroke(g, hole, lin(g, [dark ? white(0.85) : rgba(b0, 0.40), dark ? white(0.35) : rgba(b0, 0.60)], 8, 6, 44, 50), 1.5) })
    within(g, () => { g.globalAlpha *= 0.5; stroke(g, shape(q => q.arc(27, 27, 22, PI, 2 * PI)), dark ? white(0.35) : rgba(b0, 0.70), 1) })
  }
}
