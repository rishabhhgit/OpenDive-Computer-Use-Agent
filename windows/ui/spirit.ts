import { draw, parts, pose, rgba, shade, WEARS, type Dyed, type Pose } from './figure.ts'

// The logo is OpenDive itself, and it is alive: it looks at the pointer, blinks, hops when you click it and laughs when you stroke it.
// It holds a hand to its ear while it listens, pulls the mask over its eyes and dives while it works, and raises its hand when it needs you.
// The same as native/Logo.swift on the Mac.

/** People who want nothing to move. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-still')

// ---------- one clock for everything that moves ----------
type Mover = (now: number) => boolean | number
const live = new Set<Mover>(), naps = new Map<Mover, number>()
let going = 0
function beat(ms: number) {
  for (const f of live) {
    const next = f(ms / 1000)
    if (next === true) continue
    live.delete(f)
    // It wakes half a picture early, and then draws with the next one. Otherwise it would always come one picture late.
    if (next) naps.set(f, setTimeout(() => animate(f), next * 1000 - 8) as unknown as number)
  }
  going = live.size ? requestAnimationFrame(beat) : 0
}
/** Calls `f` with every picture of the screen until it returns false, or after so many seconds if it returns a number. While nothing moves, nothing is drawn, and it costs nothing. */
export function animate(f: Mover) { clearTimeout(naps.get(f)); naps.delete(f); live.add(f); if (!going) going = requestAnimationFrame(beat) }

/** A soft spring that pulls a number to where it should be. */
export class Spring {
  at: number; speed = 0
  constructor(at = 0) { this.at = at }
  pull(goal: number, dt: number, stiff: number, damp: number) { this.speed += ((goal - this.at) * stiff - this.speed * damp) * dt; this.at += this.speed * dt }
  rests(goal: number) { return Math.abs(goal - this.at) < 0.004 && Math.abs(this.speed) < 0.03 }
}
export type Mood = 'rest' | 'asleep' | 'listening' | 'working' | 'waiting' | 'speaking' | 'sad'
export interface Way { dx: number; dy: number }
/** How far its eyes are open so long after a blink began. */
const blink = (t: number) => (t < 0 || t > 0.17 ? 1 : Math.abs(t / 0.085 - 1))
const MOMENTS = ['rose', 'hopped', 'cheered', 'shook', 'winked', 'peeked', 'pushedAt', 'lovedAt'] as const

/** How it moves. This is kept apart from the view, so that nothing else that changes can interrupt it. */
export class Spirit {
  /** Called when something begins to move. */
  wakes: () => void = () => {}
  awake = true
  /** Seconds to the next picture, 0 for the very next. Leaps and waves need every picture. For listening, working and looking around half of them do. */
  pace = 0
  /** Moments. 0: with the next picture. Less than that: not for a long time. */
  private m = Object.fromEntries(MOMENTS.map(k => [k, -1])) as Record<(typeof MOMENTS)[number], number>
  private last = 0; private run = 0; private held = false; private near: Way | null = null; private pushed = 0; private stroked = 0; private strokedAt = 0; private side = 1; private seen = true; private nap = 0
  private s = { x: new Spring(), y: new Spring(), lean: new Spring(), size: new Spring(), mask: new Spring(), under: new Spring(), left: new Spring(), right: new Spring(), curl: new Spring(), glow: new Spring(), joy: new Spring(), smile: new Spring(1), eyes: new Spring(1), awe: new Spring(), open: new Spring() }

  /** It comes up out of the bar and waves. */
  rise() { this.m.rose = 0; this.wake() }
  /** It is pressed, or let go again. */
  hold(on: boolean) { if (this.held === on) return; this.held = on; if (!on) this.s.size.speed += 5; this.wake() }
  /** A click makes it hop. */
  hop() { this.m.hopped = 0; this.wake() }
  /** A task is done. */
  cheer() { this.m.cheered = 0; this.wake() }
  /** Something did not work. */
  shake() { this.m.shook = 0; this.wake() }
  /** It is being moved over the screen, so many points to the side since the last time. */
  push(far: number) { this.pushed = far; this.m.pushedAt = 0; this.wake() }
  /** The way from its middle to the pointer, as long as that is near. Back and forth over it, closer than `reach`, is stroking. */
  look(to: Way | null, reach = 32) {
    if (!this.near && !to) return
    if (this.near && to && Math.hypot(to.dx, to.dy) < reach) {
      const now = performance.now() / 1000
      this.stroked = (now - this.strokedAt > 0.5 ? 0 : this.stroked) + Math.hypot(to.dx - this.near.dx, to.dy - this.near.dy); this.strokedAt = now
      if (this.stroked > reach * 4) this.m.lovedAt = 0
    }
    this.near = to; this.wake()
  }
  wake() { clearTimeout(this.nap); if (!this.awake) { this.awake = true; this.last = 0 } this.wakes() }
  /** Nobody can see it, so it does not even blink. */
  show(on: boolean) { if (this.seen === on) return; this.seen = on; if (on) this.wake(); else clearTimeout(this.nap) }
  /** Nothing has to be drawn until it blinks or looks around, or something happens. */
  private sleep(mood: Mood) {
    this.awake = false
    clearTimeout(this.nap)
    if (mood === 'asleep' || !this.seen) return
    this.nap = setTimeout(() => {
      if (this.awake) return
      this.m.winked = 0; if (Math.random() < 1 / 7) { this.m.peeked = 0; this.side = Math.random() < 0.5 ? 1 : -1 }
      this.wake()
    }, 2200 + Math.random() * 4300) as unknown as number
  }

  /** How it looks at a moment. `voice` is how loud you are, from 0 to 1. */
  frame(now: number, mood: Mood, voice: number): { pose: Pose; glow: number } {
    const { m, s, near } = this, { sin, abs, max, min, PI } = Math
    for (const k of MOMENTS) if (m[k] === 0) m[k] = now
    const since = (k: (typeof MOMENTS)[number]) => (m[k] < 0 ? 1e6 : now - m[k])
    let step = this.last === 0 ? 0 : min(0.1, max(0, now - this.last))
    this.last = now; this.run += step
    const t = this.run, up = since('rose'), jump = since('hopped'), party = since('cheered'), no = since('shook'), peek = since('peeked'), loved = since('lovedAt') < 1.3
    const works = mood === 'working', listens = mood === 'listening', asks = mood === 'waiting', talks = mood === 'speaking', sad = mood === 'sad' || no < 1.2, sleeps = mood === 'asleep' && !near
    // Where it looks: at the pointer. At work its eyes go over the page.
    const far = near ? max(1, Math.hypot(near.dx, near.dy)) : 1, much = min(1, far / 70)
    let toX = near ? near.dx / far * much : 0, toY = near ? near.dy / far * much : 0
    if (!near) {
      if (works) { const k = (t / 2.6) % 1; toX = k < 0.72 ? -0.75 + 1.5 * k / 0.72 : 0.75 - 1.5 * (k - 0.72) / 0.28; toY = 0.35 }
      else if (listens) { toX = -0.35; toY = -0.1 } else if (sad) toY = 0.8; else if (peek < 1.7) toX = this.side * (peek < 0.8 ? 0.9 : -0.7)
    }
    const drag = since('pushedAt') < 0.08 ? max(-1, min(1, this.pushed / 22)) : 0, glad = loved || jump < 0.75 || party < 1.9, waves = up > 0.45 && up < 1.75
    // Its arms: one at its ear, both paddling, one raised to ask, both up when it is glad.
    let toLeft = 0, toRight = 0
    if (listens) toLeft = 118 + 10 * voice
    else if (works) { toLeft = 26 + 16 * sin(t * 3.4); toRight = 26 + 16 * sin(t * 3.4 + PI) }
    else if (asks) toRight = 104 + 13 * sin(t * 5)
    else if (talks) { toLeft = 14 + 10 * sin(t * 2.7); toRight = 24 + 20 * max(0, sin(t * 1.9)) }
    else if (sad) { toLeft = -7; toRight = -7 }
    if (waves) toRight = 92 + 20 * sin((up - 0.45) * 15)
    if (party < 1.9) { toLeft = 112 + 14 * sin(party * 16); toRight = 112 - 14 * sin(party * 16) } else if (jump < 0.6) { toLeft = 82; toRight = 82 }
    const own = listens ? -4.5 : asks ? 3.5 : works ? 2.4 * sin(t * 1.7) : sleeps ? 3 : 0
    const leans = own - 13 * drag + (loved ? 3.5 * sin(t * 9) : 0) + 2.2 * toX, shine = listens ? 0.5 + 0.5 * voice : works ? 0.5 : asks ? 0.4 : talks ? 0.45 : 0
    const speaks = talks ? 0.18 + 0.62 * abs(sin(t * 8.3) * sin(t * 3.1 + 1)) : glad ? 0.55 : listens ? 0.1 * voice : 0
    while (step > 0) {
      const dt = min(1 / 120, step), was = s.lean.speed; step -= dt
      s.x.pull(toX, dt, 120, 17); s.y.pull(toY, dt, 120, 17); s.lean.pull(leans, dt, 110, 11)
      s.size.pull(this.held ? -0.13 : listens ? 0.045 * voice : 0, dt, 420, 17)
      s.mask.pull(works ? 1 : 0, dt, 150, 17); s.under.pull(works ? 1 : 0, dt, 120, 16)
      s.left.pull(toLeft, dt, 170, 16); s.right.pull(toRight, dt, 170, 16)
      // The curl is light: it follows everything a little late.
      s.curl.speed -= (s.lean.speed - was) * 1.1
      s.curl.pull(-s.lean.at * 0.6 - 5 * s.x.at + (listens ? 14 * voice : 0), dt, 150, 7)
      s.glow.pull(shine, dt, 60, 15); s.joy.pull(glad ? 1 : 0, dt, 320, 34)
      s.awe.pull(listens ? 0.5 + 0.5 * voice : asks ? 0.6 : 0, dt, 120, 18); s.smile.pull(sad ? -0.9 : 1, dt, 130, 20)
      s.eyes.pull(sleeps ? 0 : sad ? 0.82 : 1, dt, 160, 24); s.open.pull(speaks, dt, 380, 32)
    }
    const p = pose({
      lookX: max(-1.1, min(1.1, s.x.at)), lookY: max(-1.1, min(1.1, s.y.at)), lean: s.lean.at, left: s.left.at, right: s.right.at, curl: max(-34, min(34, s.curl.at)), mask: s.mask.at, under: max(0, s.under.at),
      joy: max(0, min(1, s.joy.at)), awe: s.awe.at, smile: s.smile.at, open: max(0, s.open.at), t, eyes: max(0, min(1, s.eyes.at)) * blink(since('winked')),
    })
    // While something goes on it blinks by itself.
    if (works || listens || asks || talks) p.eyes *= blink((t + 1) % 3.9)
    if (works) { p.y = -1.6 + 1.6 * sin(t * 2.6); const l = (t / 1.9) % 1; p.light = l < 0.6 ? l / 0.6 : -1 }
    if (listens) p.y = -1.5 * voice
    if (talks) p.y = -0.9 * abs(sin(t * 4.1))
    // A leap: up in an arc, and it gives way where it lands.
    let tall = s.size.at
    const leap = (u: number, high: number) => { if (u > 0 && u < 1) { p.y -= high * 4 * u * (1 - u); tall += 0.06 * sin(u * PI) } else if (u >= 1 && u < 1.5) tall -= 0.12 * sin((u - 1) * 2 * PI) }
    leap(jump / 0.46, 15); leap(party / 0.42, 17); leap((party - 0.62) / 0.42, 13); leap((party - 1.22) / 0.36, 8)
    // It comes up out of the bar like out of water, a little too high, and settles.
    if (up < 1.1) {
      const u = min(1, up / 0.42), e = 1 - (1 - u) ** 3
      p.rising = up < 0.6; p.y += 104 * (1 - e) - 11 * sin(min(1, up / 0.8) * PI) * e
      tall += up < 0.42 ? 0.10 * sin(u * PI) : up < 0.95 ? -0.07 * sin((up - 0.42) / 0.53 * PI) : 0
    }
    if (no < 0.6) p.x = 5.5 * sin(no * 32) * (1 - no / 0.6)
    p.high = 1 + tall; p.wide = 1 - tall * 0.55
    this.pace = this.held || loved || up < 1.9 || jump < 1 || party < 2 || no < 0.7 || since('pushedAt') < 0.3 ? 0 : 1 / 30
    const quiet = ['rest', 'asleep', 'sad'].includes(mood) && !this.held && !loved && up > 1.8 && jump > 1 && party > 2 && no > 1.3 && peek > 1.8 && since('winked') > 0.2 && since('pushedAt') > 0.1
    if (quiet && s.x.rests(toX) && s.y.rests(toY) && [s.size, s.mask, s.under, s.glow, s.joy, s.open, s.awe].every(v => v.rests(0)) && s.eyes.rests(sleeps ? 0 : sad ? 0.82 : 1) && s.smile.rests(sad ? -0.9 : 1)
      && abs(s.lean.at - leans) < 0.05 && abs(s.lean.speed) < 0.3 && abs(s.left.at - toLeft) + abs(s.right.at - toRight) < 0.4 && abs(s.curl.speed) < 0.6) this.sleep(mood)
    return { pose: p, glow: max(0, min(1, s.glow.at)) }
  }
}
/** One moment that stands for the mood, for pictures and for people who want nothing to move. */
export function still(m: Mood, voice = 0): { pose: Pose; glow: number } {
  switch (m) {
    case 'asleep': return { pose: pose({ eyes: 0, lean: 3 }), glow: 0 }
    case 'listening': return { pose: pose({ left: 118, lean: -4.5, lookX: -0.35, awe: 0.8, curl: 8 }), glow: 0.5 + 0.5 * voice }
    case 'working': return { pose: pose({ mask: 1, under: 1, left: 38, right: 16, lookX: 0.35, lookY: 0.3, light: 0.66, t: 0.9 }), glow: 0.5 }
    case 'waiting': return { pose: pose({ right: 108, lean: 3.5, awe: 0.6 }), glow: 0.4 }
    case 'speaking': return { pose: pose({ left: 14, right: 44, open: 0.55 }), glow: 0.45 }
    case 'sad': return { pose: pose({ left: -7, right: -7, smile: -0.9, lookY: 0.8, eyes: 0.82 }), glow: 0 }
    default: return { pose: pose(), glow: 0 }
  }
}

/** The room around it, where it hops, waves and lets bubbles go, in parts of its size. */
const AIR = 0.36
/** The logo on a page. */
export class Logo {
  readonly canvas = document.createElement('canvas'); readonly spirit: Spirit
  /** How loud you are, from 0 to 1. */
  voice = 0
  private g = this.canvas.getContext('2d')!; private side: number; private theme = ''; private mood: Mood = 'rest'; private dyed: Dyed | null = null; private scale = 0
  constructor(side: number, spirit = new Spirit()) {
    this.side = side; this.spirit = spirit; this.canvas.className = 'logo'
    this.canvas.style.width = this.canvas.style.height = `${side * (1 + 2 * AIR)}px`; this.canvas.style.margin = `${-side * AIR}px`
    spirit.wakes = () => animate(this.beat)
  }
  set(theme: string, mood: Mood) {
    const scale = Math.max(1, devicePixelRatio)
    if (theme !== this.theme || scale !== this.scale) {
      this.theme = theme; this.scale = scale
      void parts(WEARS[theme] ?? WEARS.cream, this.side, scale).then(d => { if (theme === this.theme && scale === this.scale) { this.dyed = d; this.canvas.width = this.canvas.height = Math.round(this.side * (1 + 2 * AIR) * scale); this.spirit.wake() } })
    }
    if (mood !== this.mood) { this.mood = mood; this.spirit.wake() }
  }
  wake() { animate(this.beat) }
  private beat = (now: number) => {
    if (!this.dyed || !this.canvas.isConnected) return false
    const quiet = calm(), { pose: p, glow } = quiet ? still(this.mood, this.voice) : this.spirit.frame(now, this.mood, this.voice), { g, side } = this, wide = side * (1 + 2 * AIR)
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0); g.clearRect(0, 0, wide, wide)
    // While something goes on it shines a little on what is around it, and with a voice more.
    if (glow > 0.01) {
      const x = wide / 2, y = wide / 2 + side * 0.04, r = side * (0.56 + 0.12 * glow), c = (WEARS[this.theme] ?? WEARS.cream).fur[4]
      g.globalAlpha = glow; g.fillStyle = shade(g, x, y, side * 0.2, r, [[0, rgba(c, 0.75)], [0.5, rgba(c, 0.34)], [1, rgba(c, 0)]]); g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); g.globalAlpha = 1
    }
    g.translate(side * AIR, side * AIR); draw(g, side, p, this.dyed)
    return !quiet && this.spirit.awake && (this.spirit.pace || true)
  }
}
