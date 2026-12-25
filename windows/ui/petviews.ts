import type { Personal } from './board.ts'
import { bubble, rgba } from './figure.ts'
import { theme } from './look.ts'
import { Life, Portrait, rest, species, type Feeling, type Moment } from './pet.ts'
import { animate, calm, type Job, type Way } from './spirit.ts'

// Where the pet lives: next to the logo, on the stage where you choose it, and on the open screen while the agent works. As in native/PetViews.swift.

type G = CanvasRenderingContext2D
const { sin, cos, abs, max, min, hypot, PI } = Math
const rgb = (s: string): [number, number, number] => { const n = parseInt(s.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255] }
/** A canvas with sharp pixels, and its pen in points. */
function sheet(c: HTMLCanvasElement, w: number, h: number): G {
  const k = max(1, devicePixelRatio), g = c.getContext('2d')!, W = Math.round(w * k), H = Math.round(h * k)
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = `${w}px`; c.style.height = `${h}px` }
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h)
  return g
}
const HELPS: Partial<Record<Job, Partial<Moment>>> = {
  think: { right: 0.62, nod: 7, gazeX: 0.5, gazeY: -0.8 }, type: { left: 0.36, right: 0.12, gazeY: 0.75, headY: 2 }, key: { left: 0.36, right: 0.12, gazeY: 0.75, headY: 2 }, click: { left: 0.36, right: 0.12, gazeY: 0.75, headY: 2 },
  open: { right: 0.84, gazeX: -0.9, headX: -3, ears: 1 }, hover: { right: 0.84, gazeX: -0.9, headX: -3, ears: 1 }, scroll: { right: 0.6, gazeX: 0.6, gazeY: 0.3 }, drag: { right: 0.6, gazeX: 0.6, gazeY: 0.3 }, draw: { right: 0.6, gazeX: 0.6, gazeY: 0.3 },
  wait: { gazeX: -0.6, gazeY: 0.5, eye: 0.8 }, oops: { left: 0.6, right: 0.6, eye: 1.15, ears: 1, open: 0.3, grin: -0.3 }, offline: { ears: -0.8, gazeY: -0.8, grin: -0.7 }, look: { gazeX: 0.6, ears: 0.9 },
}
/** For people who want nothing to move. */
export function posed(m: Feeling, job: Job = 'look'): Moment {
  switch (m) {
    case 'asleep': return rest({ eye: 0, headY: 4, nod: 6 })
    case 'listening': case 'hearing': return rest({ ears: 1, nod: 5 })
    case 'asking': return rest({ right: 0.95, ears: 1 })
    case 'sad': return rest({ ears: -1, grin: -1, headY: 4 })
    case 'busy': return rest(HELPS[job])
    default: return rest()
  }
}

/** The pet, standing on the edge of something. A press is a trick, and stroking makes it happy. */
export class Perch {
  readonly canvas = document.createElement('canvas'); readonly life: Life
  voice = 0
  /** Where the pointer is on the page. */
  pointer: { x: number; y: number } | null = null
  private art: Portrait | null = null; private me: Personal | null = null; private mood: Feeling = 'idle'; private away = false; private seen = true; private hover = false; private size: number; private from: Way | null = null
  constructor(life: Life, size = 46) {
    this.life = life; this.size = size
    this.canvas.className = 'perch'; this.canvas.style.width = `${size * 1.4}px`; this.canvas.style.height = `${size * 1.6}px`
    const c = this.canvas
    c.onpointermove = e => { this.hover = true; if (this.from) life.stroke(hypot(e.offsetX - this.from.dx, e.offsetY - this.from.dy)); this.from = { dx: e.offsetX, dy: e.offsetY } }
    c.onpointerleave = () => { this.hover = false; this.from = null }
    c.onclick = () => life.trick()
    life.wakes = () => animate(this.beat)
  }
  /** `away`: it is out on the screen. `seen`: somebody can see it. */
  set(me: Personal, mood: Feeling, away: boolean, seen: boolean) {
    if (me !== this.me) { this.me = me; this.art = new Portrait(me) }
    if (mood === this.mood && away === this.away && seen === this.seen && this.canvas.width !== 300) return
    this.mood = mood; this.away = away; this.seen = seen
    animate(this.beat)
  }
  /** The middle of its face, on the page. */
  get home() { const r = this.canvas.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - r.height * 0.36 } }
  private beat = (now: number) => {
    const { art, life, size } = this
    if (!art || !this.canvas.isConnected) return false
    const g = sheet(this.canvas, size * 1.4, size * 1.6), k = size / 100
    if (this.away || !this.seen) return false
    const h = this.home, p = calm() ? posed(this.mood, life.job) : life.pose(now, this.mood, this.pointer && { dx: this.pointer.x - h.x, dy: this.pointer.y - h.y }, this.voice)
    g.translate(size * 0.7 - 50 * k, size * 1.6 - 97 * k); g.scale(k, k)
    art.draw(g, p)
    if (calm()) return false
    art.flying(g, life.bits, now)
    return this.hover || life.pace < 0.02 ? true : life.pace
  }
}

/** Water with rising bubbles, as a function of time only. */
function water(g: G, w: number, h: number, now: number, count: number, big: number, free?: [number, number]) {
  for (let n = 0; n < count; n++) {
    const own = (n * 0.618) % 1, u = (now * (0.10 + 0.10 * own) + n * 0.37) % 1, s = big * (0.35 + 0.65 * own), x = w * (0.05 + 0.9 * ((n * 0.414 + 0.13) % 1)) + 3 * sin(now * 1.3 + n)
    if (free && x > free[0] && x < free[1]) continue
    g.save(); g.globalAlpha = min(1, u * 6) * min(1, (1 - u) * 5) * 0.8; bubble(g, x, h - (h + s) * u, s); g.restore()
  }
}
/** The whole pet under water, big enough to play with. */
export class Stage {
  readonly canvas = document.createElement('canvas'); readonly life = new Life()
  private art: Portrait | null = null; private me: Personal | null = null; private seen = true; private pointer: { x: number; y: number } | null = null; private from: Way | null = null
  static readonly high = 164
  constructor() {
    const c = this.canvas; c.className = 'sea-stage'
    c.onpointermove = e => { this.pointer = { x: e.offsetX, y: e.offsetY }; if (this.from && abs(e.offsetX - c.clientWidth / 2) < 60) this.life.stroke(hypot(e.offsetX - this.from.dx, e.offsetY - this.from.dy)); this.from = { dx: e.offsetX, dy: e.offsetY } }
    c.onpointerleave = () => { this.from = null }
    c.onclick = () => { if (this.me?.pet) this.life.trick() }
  }
  set(me: Personal, seen: boolean) { if (me !== this.me) { this.me = me; this.art = new Portrait(me) } this.seen = seen; if (seen) animate(this.beat) }
  private beat = (now: number) => {
    const { me, art, canvas: c } = this, w = c.parentElement?.clientWidth ?? 0, h = Stage.high
    if (!me || !art || !this.seen || !w || !c.isConnected) return false
    const g = sheet(c, w, h), still = calm(), t = still ? 3 : now
    this.sea(g, w, h, t, me)
    if (me.pet) {
      const p = still ? rest() : this.life.pose(now, 'idle', this.pointer && { dx: this.pointer.x - w / 2, dy: this.pointer.y - h / 2 }), k = 1.2, up = max(0, min(1, -p.y / 30))
      // A shadow on the sand that gets smaller when it jumps.
      g.fillStyle = `rgba(0,0,0,${0.26 - 0.12 * up})`; g.beginPath(); g.ellipse(w / 2, h - 16, 30 - 10 * up, 5, 0, 0, 2 * PI); g.fill()
      g.translate(w / 2 - 50 * k, h - 17 - 95 * k); g.scale(k, k); art.draw(g, p)
      if (!still) art.flying(g, this.life.bits, now)
    }
    return !still
  }
  private sea(g: G, w: number, h: number, now: number, me: Personal) {
    const t = theme(me.theme), [l0, l1] = t.light.map(rgb), fade = (a: string[], x: number, y: number, x2: number, y2: number) => { const s = g.createLinearGradient(x, y, x2, y2); a.forEach((c, i) => s.addColorStop(i / (a.length - 1), c)); return s }
    g.fillStyle = me.glass === 'dark' ? t.deep : '#fff'; g.fillRect(0, 0, w, h)
    g.fillStyle = fade([`rgba(${l0},0.78)`, `rgba(${l1},0.55)`, me.glass === 'dark' ? t.deep : t.light[1]], 0, 0, 0, h * 1.35); g.fillRect(0, 0, w, h)
    // Light from the surface.
    for (let n = 0; n < 5; n++) {
      const x = w * (0.08 + 0.21 * n) + 9 * sin(now * 0.35 + n * 1.7), v = 20 + 10 * sin(n * 2.3)
      g.fillStyle = fade([`rgba(255,255,255,${0.17 + 0.05 * sin(now * 0.6 + n)})`, 'rgba(255,255,255,0)'], 0, 0, 0, h * 0.9); g.beginPath(); g.moveTo(x, -4); g.lineTo(x + v, -4); g.lineTo(x + v * 2.4 - 58, h); g.lineTo(x - 58, h); g.closePath(); g.fill()
    }
    // Sand, and plants that sway.
    g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'
    for (const [x, high, n] of [[34, 62, 0], [48, 40, 1.4], [w - 104, 40, 2.1], [w - 92, 27, 3.3]]) for (const side of [-1, 1]) {
      g.strokeStyle = fade([rgba(0x9CF2C4, 0.75), rgba(0x1F7D6B, 0.75)], 0, h - high, 0, h); g.beginPath(); g.moveTo(x + side * 2, h - 8)
      for (let i = 1; i <= 8; i++) { const u = i / 8; g.lineTo(x + side * (2 + 6 * sin(u * 3)) + 9 * u * sin(now * 0.9 + n + u * 2.4), h - 8 - high * u * (side < 0 ? 1 : 0.8)) }
      g.stroke()
    }
    g.fillStyle = fade([rgba(0xF6E3BC, 0.92), rgba(0xB99A6A)], 0, h - 24, 0, h + 10); g.beginPath(); g.ellipse(w / 2, h + 10, w / 2 + 60, 33, 0, 0, 2 * PI); g.fill()
    // None behind the text that stands here as long as there is no pet.
    water(g, w, h, now, me.pet ? 18 : 40, 11, me.pet ? undefined : [38, w - 38])
  }
}
/** A small, still picture of a pet, to choose from. */
export function face(c: HTMLCanvasElement, me: Personal, size: number) { const g = sheet(c, size, size); g.scale(size / 54, size / 54); new Portrait(me).window(g, rest()) }

/** Out on the screen: it swims to where the agent works, as if on a soft spring, and leaves bubbles behind. */
export class Diver {
  readonly canvas = document.createElement('canvas'); readonly life: Life
  at = { x: 0, y: 0 }; goal = { x: 0, y: 0 }; private speed = { dx: 0, dy: 0 }; private trail: { x: number; y: number; size: number; born: number }[] = []; private last = 0; private puff = 0; private art: Portrait | null = null; private out = false
  constructor(life: Life) { this.life = life; this.canvas.className = 'diver' }
  start(from: { x: number; y: number }, me: Personal) { this.at = { ...from }; this.speed = { dx: 0, dy: 0 }; this.trail = []; this.last = 0; this.art = new Portrait(me); this.out = true; animate(this.beat) }
  stop() { this.out = false }
  get there() { return hypot(this.goal.x - this.at.x, this.goal.y - this.at.y) < 26 }
  private beat = (now: number) => {
    if (!this.out || !this.art) return false
    let left = this.last === 0 ? 0 : min(0.1, max(0, now - this.last))
    this.last = now
    const { at, goal, speed: v } = this, side = 260, k = 0.62
    // Small steps, so it moves the same however often the screen is drawn.
    while (left > 0) { const dt = min(1 / 120, left); left -= dt; v.dx += ((goal.x - at.x) * 17 - v.dx * 7.2) * dt; v.dy += ((goal.y - at.y) * 17 - v.dy * 7.2) * dt; at.x += v.dx * dt; at.y += v.dy * dt }
    const fast = hypot(v.dx, v.dy), any = (a: number, b: number) => a + Math.random() * (b - a)
    if (now - this.puff > (fast > 110 ? 0.045 : 0.6)) { this.puff = now; this.trail.push({ x: at.x + any(-13, 13), y: at.y + any(-10, 12), size: any(3, 9), born: now }) }
    this.trail = this.trail.filter(d => now - d.born < 1.2)
    const g = sheet(this.canvas, side, side), edge = rgb(this.art.theme.light[1])
    this.canvas.style.transform = `translate(${at.x - side / 2}px, ${at.y - side / 2}px)`
    for (const d of this.trail) {
      const u = (now - d.born) / 1.2, x = d.x - at.x + side / 2 + 3 * sin(u * 7 + d.size), y = d.y - at.y + side / 2 - 40 * u, off = hypot(x - side / 2, y - side / 2) / (side / 2)
      g.globalAlpha = max(0, 1 - off * off) * (1 - u); bubble(g, x, y, d.size * (0.7 + 0.5 * u), edge)
    }
    g.globalAlpha = 1; g.translate(side / 2, side / 2); g.scale(k, k); g.translate(-50, -58)
    // A soft glow, so it can be seen on any page.
    const s = g.createRadialGradient(50, 58, 16, 50, 58, 56); s.addColorStop(0, 'rgba(0,0,0,0.26)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(-8, 0, 116, 116)
    this.art.draw(g, this.life.pose(now, 'swimming', { dx: goal.x - at.x, dy: goal.y - at.y + 40 }, 0, v), true); this.art.flying(g, this.life.bits, now)
    // Once it has arrived it only floats there.
    return fast < 9 && this.there ? 1 / 30 : true
  }
}

/** Bubbles and sparks burst out from under the bar when a task is done. `x`, `y`: the middle of its lower edge. */
export function party(c: HTMLCanvasElement, me: Personal, x: number, y: number, wide: number) {
  const t = theme(me.theme), high = 300, w = wide + 180, began = performance.now() / 1000, edge = rgb(t.light[1])
  c.className = 'party'; c.style.transform = `translate(${x - w / 2}px, ${y - 16}px)`
  animate(() => {
    const now = performance.now() / 1000 - began
    if (now > 2.3 || !c.isConnected) { c.remove(); return false }
    const g = sheet(c, w, high)
    for (let n = 0; n < 34; n++) {
      const r = (n * 0.618) % 1, q = (n * 0.414 + 0.2) % 1, u = (now - 0.12 * q) / (1.3 + 0.6 * r)
      if (u <= 0 || u >= 1) continue
      const reach = 60 + 130 * q, ease = 1 - (1 - u) ** 2.6, px = w / 2 + (r - 0.5) * wide * 0.86 + (r - 0.5) * 150 * ease
      g.save(); g.globalAlpha = min(1, u * 9) * (u > 0.7 ? (1 - u) / 0.3 : 1)
      if (n % 3 === 0) {
        const a = u * 5 + n, flat = abs(cos(a * 1.7))
        g.translate(px, reach * ease + 26 * u * u); g.rotate(a); g.fillStyle = [t.light[0], t.light[2], '#FFE08A', '#FF9DB8'][n % 4]; g.beginPath(); g.roundRect(-3.6, -1.7 * flat - 0.4, 7.2, 3.4 * flat + 0.8, 1.2); g.fill()
      } else bubble(g, px + 5 * sin(now * 3 + n), reach * ease - 34 * u * u, 6 + 12 * q, edge)
      g.restore()
    }
    return true
  })
}
export { species }
