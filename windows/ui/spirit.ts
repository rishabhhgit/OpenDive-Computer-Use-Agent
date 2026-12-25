import { draw, parts, pose, rgba, shade, WEARS, type Dyed, type Pose } from './figure.ts'

// The logo is OpenDive itself, and it is alive: it looks at the pointer, blinks, hops when you click it and laughs when you stroke it.
// It holds a hand to its ear while it listens, pulls the mask over its eyes and dives while it works, and raises its hand when it needs you.
// At work it does what the agent does: it types, points, searches, draws, thinks or waits. And it notices what is around it, such as a late hour.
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
export type Mood = 'rest' | 'asleep' | 'listening' | 'working' | 'waiting' | 'sad'
export interface Way { dx: number; dy: number }
/** What the agent is at right now. The engine says it before every step, see engine/computer.ts. */
export type Job = 'think' | 'look' | 'open' | 'click' | 'type' | 'key' | 'scroll' | 'drag' | 'draw' | 'hover' | 'wait' | 'oops' | 'offline'
export const JOBS: Job[] = ['think', 'look', 'open', 'click', 'type', 'key', 'scroll', 'drag', 'draw', 'hover', 'wait', 'oops', 'offline']
/** Doing one of these again is something new. */
export const again = (j: Job) => j === 'click' || j === 'key' || j === 'oops'
/** What is going on around them: late at night, a battery that is nearly empty, no internet. */
export interface Air { late: boolean; tired: boolean; offline: boolean }
export const FRESH: Air = { late: false, tired: false, offline: false }
/** How far its eyes are open so long after a blink began. */
const blink = (t: number) => (t < 0 || t > 0.17 ? 1 : Math.abs(t / 0.085 - 1))
const MOMENTS = ['rose', 'hopped', 'cheered', 'shook', 'winked', 'peeked', 'pushedAt', 'lovedAt', 'gasped', 'yawned', 'jobAt'] as const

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
  job: Job = 'think'; private around = FRESH
  /** The next thing it does at work. Every click is a new one. */
  at(j: Job) { if (j !== this.job || again(j)) { this.job = j; this.m.jobAt = 0 } this.wake() }
  get air() { return this.around }
  set air(a: Air) { if (a.late !== this.around.late || a.tired !== this.around.tired || a.offline !== this.around.offline) { this.around = a; this.wake() } }
  /** You said something nice. */
  love() { this.m.lovedAt = 0; this.wake() }
  /** Something came suddenly. */
  gasp() { this.m.gasped = 0; this.wake() }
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
      this.m.winked = 0; if (mood === 'rest' && (this.air.late || this.air.tired) && Math.random() < 1 / 6) this.m.yawned = 0; else if (Math.random() < 1 / 7) { this.m.peeked = 0; this.side = Math.random() < 0.5 ? 1 : -1 }
      this.wake()
    }, 2200 + Math.random() * 4300) as unknown as number
  }

  /** How it looks at a moment. `voice` is how loud you are, from 0 to 1. */
  frame(now: number, mood: Mood, voice: number): { pose: Pose; glow: number } {
    const { m, s, near, job, air } = this, { sin, cos, abs, max, min, exp, PI } = Math
    for (const k of MOMENTS) if (m[k] === 0) m[k] = now
    const since = (k: (typeof MOMENTS)[number]) => (m[k] < 0 ? 1e6 : now - m[k])
    let step = this.last === 0 ? 0 : min(0.1, max(0, now - this.last))
    this.last = now; this.run += step
    const t = this.run, up = since('rose'), jump = since('hopped'), party = since('cheered'), no = since('shook'), peek = since('peeked'), loved = since('lovedAt') < 1.3
    const works = mood === 'working', listens = mood === 'listening', asks = mood === 'waiting', sad = mood === 'sad' || no < 1.2, sleeps = mood === 'asleep' && !near, rests = mood === 'rest'
    const ago = since('jobAt'), fright = since('gasped'), yawn = since('yawned') < 2 ? sin(PI * since('yawned') / 2) : 0
    // Where it looks: at the pointer. At work its eyes go over the page.
    const far = near ? max(1, Math.hypot(near.dx, near.dy)) : 1, much = min(1, far / 70)
    let toX = near ? near.dx / far * much : 0, toY = near ? near.dy / far * much : 0
    if (!near) {
      if (works && job !== 'look') switch (job) {
        case 'think': toX = 0.55 + 0.25 * sin(t * 0.9); toY = -0.8; break
        case 'type': case 'key': toX = 0.35 * sin(t * 2.3); toY = 0.85; break
        case 'open': case 'hover': toX = -0.2 + 0.8 * sin(t * 2.4); toY = -0.15; break
        case 'scroll': toY = 0.8 * sin(t * 3.2); break
        case 'drag': case 'draw': toX = -0.2 - 0.7 * cos(t * 3.6); toY = 0.35 + 0.4 * sin(t * 3.6); break
        case 'click': toX = -0.8; toY = 0.35; break
        case 'wait': toX = -0.55; toY = 0.7; break
        case 'offline': toX = 0.8 * sin(t * 0.9); toY = -0.85
      } else if (works) { const k = (t / 2.6) % 1; toX = k < 0.72 ? -0.75 + 1.5 * k / 0.72 : 0.75 - 1.5 * (k - 0.72) / 0.28; toY = 0.35 }
      else if (listens) { toX = -0.35; toY = -0.1 } else if (sad) toY = 0.8; else if (peek < 1.7) toX = this.side * (peek < 0.8 ? 0.9 : -0.7); else if (rests && air.offline) { toX = 0.4; toY = -0.6 }
    }
    const drag = since('pushedAt') < 0.08 ? max(-1, min(1, this.pushed / 22)) : 0, glad = loved || jump < 0.75 || party < 1.9, waves = up > 0.45 && up < 1.75
    // Its arms: one at its ear, both paddling, one raised to ask, both up when it is glad.
    let toLeft = 0, toRight = 0
    if (listens) toLeft = 118 + 10 * voice
    else if (works) switch (job) {
      // A hand at its head.
      case 'think': toLeft = 12; toRight = 112 + 4 * sin(t * 2.2); break
      case 'type': toLeft = 34 + 18 * sin(t * 21); toRight = 34 - 18 * sin(t * 21); break
      case 'key': toLeft = 26 + 44 * exp(-ago * 7); toRight = 26; break
      case 'click': toLeft = 30 + 66 * exp(-ago * 5); toRight = 12; break
      // A hand over its eyes, to see far.
      case 'open': case 'hover': toLeft = 132; toRight = 20 + 8 * sin(t * 2.4); break
      case 'scroll': toLeft = 62 + 34 * sin(t * 3.2); toRight = 14; break
      case 'drag': case 'draw': toLeft = 74 + 32 * sin(t * 3.6); toRight = 18; break
      case 'wait': toLeft = 6; toRight = 8 + 12 * max(0, sin(t * 6)); break
      case 'oops': toLeft = toRight = 84 * exp(-ago * 1.4); break
      case 'offline': toLeft = toRight = 24; break
      default: toLeft = 26 + 16 * sin(t * 3.4); toRight = 26 + 16 * sin(t * 3.4 + PI)
    }
    else if (asks) toRight = 104 + 13 * sin(t * 5)
    else if (sad) { toLeft = -7; toRight = -7 } else if (rests && air.tired) toLeft = toRight = -5
    if (yawn > 0) toLeft = 104 * yawn
    if (fright < 0.7) toLeft = toRight = 70
    if (waves) toRight = 92 + 20 * sin((up - 0.45) * 15)
    if (party < 1.9) { toLeft = 112 + 14 * sin(party * 16); toRight = 112 - 14 * sin(party * 16) } else if (jump < 0.6) { toLeft = 82; toRight = 82 }
    const own = listens ? -4.5 : asks ? 3.5 : works ? (job === 'think' ? 4.5 : job === 'drag' || job === 'draw' ? 4 * cos(t * 3.6) : job === 'wait' ? 2.5 * sin(t * 1.1) : job === 'type' ? 0.8 * sin(t * 10.5) : 2.4 * sin(t * 1.7)) : sleeps ? 3 : rests && air.tired ? 2 : 0
    const leans = own - 13 * drag + (loved ? 3.5 * sin(t * 9) : 0) + 2.2 * toX, shine = listens ? 0.5 + 0.5 * voice : works ? 0.5 : asks ? 0.4 : 0
    // To act it pulls the mask over its eyes. To think it pushes it up again, so you see its face.
    const oh = max(works && job === 'oops' ? exp(-ago * 1.4) : 0, fright < 1.2 ? 1 - fright / 1.2 : 0), dives = works && !['think', 'wait', 'oops', 'offline'].includes(job) ? 1 : 0
    const speaks = glad ? 0.55 : oh > 0.1 ? 0.42 * oh : yawn > 0 ? 0.95 * yawn : listens ? 0.1 * voice : 0
    // How far its eyes are open, how it smiles and how much it wonders.
    const lids = sleeps || yawn > 0.5 ? 0 : sad ? 0.82 : works && job === 'wait' ? 0.8 : rests && !near && !glad ? (air.tired ? 0.62 : air.late ? 0.72 : 1) : 1
    const grin = sad ? -0.9 : works ? (job === 'offline' ? -0.7 : job === 'oops' ? -0.4 : job === 'think' || job === 'wait' ? 0.3 : 1) : rests ? (air.offline ? -0.2 : air.tired ? 0.25 : 1) : 1
    const wonder = max(oh, listens ? 0.5 + 0.5 * voice : asks ? 0.6 : works && (job === 'look' || job === 'open' || job === 'hover') ? 0.4 : 0)
    while (step > 0) {
      const dt = min(1 / 120, step), was = s.lean.speed; step -= dt
      s.x.pull(toX, dt, 120, 17); s.y.pull(toY, dt, 120, 17); s.lean.pull(leans, dt, 110, 11)
      s.size.pull(this.held ? -0.13 : listens ? 0.045 * voice : 0, dt, 420, 17)
      s.mask.pull(dives, dt, 150, 17); s.under.pull(dives, dt, 120, 16)
      s.left.pull(toLeft, dt, 170, 16); s.right.pull(toRight, dt, 170, 16)
      // The curl is light: it follows everything a little late.
      s.curl.speed -= (s.lean.speed - was) * 1.1
      s.curl.pull(-s.lean.at * 0.6 - 5 * s.x.at + (listens ? 14 * voice : 0), dt, 150, 7)
      s.glow.pull(shine, dt, 60, 15); s.joy.pull(glad ? 1 : 0, dt, 320, 34)
      s.awe.pull(wonder, dt, 120, 18); s.smile.pull(grin, dt, 130, 20)
      s.eyes.pull(lids, dt, 160, 24); s.open.pull(speaks, dt, 380, 32)
    }
    const p = pose({
      lookX: max(-1.1, min(1.1, s.x.at)), lookY: max(-1.1, min(1.1, s.y.at)), lean: s.lean.at, left: s.left.at, right: s.right.at, curl: max(-34, min(34, s.curl.at)), mask: s.mask.at, under: max(0, s.under.at),
      joy: max(0, min(1, s.joy.at)), awe: s.awe.at, smile: s.smile.at, open: max(0, s.open.at), t, eyes: max(0, min(1, s.eyes.at)) * blink(since('winked')),
    })
    // While something goes on it blinks by itself.
    if (works || listens || asks) p.eyes *= blink((t + 1) % 3.9)
    if (works) { p.y = job === 'type' ? -0.9 * abs(sin(t * 10.5)) : job === 'click' || job === 'key' ? 1.6 * exp(-ago * 9) : -1.6 + 1.6 * sin(t * 2.6); const l = (t / 1.9) % 1; p.light = l < 0.6 ? l / 0.6 : -1 }
    if (listens) p.y = -1.5 * voice
    // A leap: up in an arc, and it gives way where it lands.
    let tall = s.size.at
    const leap = (u: number, high: number) => { if (u > 0 && u < 1) { p.y -= high * 4 * u * (1 - u); tall += 0.06 * sin(u * PI) } else if (u >= 1 && u < 1.5) tall -= 0.12 * sin((u - 1) * 2 * PI) }
    leap(fright / 0.3, 9); leap(jump / 0.46, 15); leap(party / 0.42, 17); leap((party - 0.62) / 0.42, 13); leap((party - 1.22) / 0.36, 8)
    // It comes up out of the bar like out of water, a little too high, and settles.
    if (up < 1.1) {
      const u = min(1, up / 0.42), e = 1 - (1 - u) ** 3
      p.rising = up < 0.6; p.y += 104 * (1 - e) - 11 * sin(min(1, up / 0.8) * PI) * e
      tall += up < 0.42 ? 0.10 * sin(u * PI) : up < 0.95 ? -0.07 * sin((up - 0.42) / 0.53 * PI) : 0
    }
    if (no < 0.6) p.x = 5.5 * sin(no * 32) * (1 - no / 0.6)
    p.high = 1 + tall; p.wide = 1 - tall * 0.55
    this.pace = this.held || loved || up < 1.9 || jump < 1 || party < 2 || no < 0.7 || fright < 0.6 || since('pushedAt') < 0.3 ? 0 : 1 / 30
    const quiet = ['rest', 'asleep', 'sad'].includes(mood) && !this.held && !loved && up > 1.8 && jump > 1 && party > 2 && no > 1.3 && peek > 1.8 && fright > 1.3 && yawn === 0 && since('winked') > 0.2 && since('pushedAt') > 0.1
    if (quiet && s.x.rests(toX) && s.y.rests(toY) && [s.size, s.mask, s.under, s.glow, s.joy, s.awe].every(v => v.rests(0)) && s.open.rests(speaks) && s.eyes.rests(lids) && s.smile.rests(grin)
      && abs(s.lean.at - leans) < 0.05 && abs(s.lean.speed) < 0.3 && abs(s.left.at - toLeft) + abs(s.right.at - toRight) < 0.4 && abs(s.curl.speed) < 0.6) this.sleep(mood)
    return { pose: p, glow: max(0, min(1, s.glow.at)) }
  }
}
/** One moment that stands for the mood, for pictures and for people who want nothing to move. */
const AT_WORK: Partial<Record<Job, Partial<Pose>>> = {
  think: { mask: 0, under: 0, left: 12, right: 112, lean: 4.5, lookX: 0.6, lookY: -0.8, smile: 0.3, light: -1 }, type: { left: 48, right: 20, lookX: 0, lookY: 0.85 }, key: { left: 48, right: 20, lookX: 0, lookY: 0.85 },
  open: { left: 132, right: 24, lean: -3, lookX: 0.7, lookY: -0.15, awe: 0.4 }, hover: { left: 132, right: 24, lean: -3, lookX: 0.7, lookY: -0.15, awe: 0.4 }, click: { left: 92, right: 12, lean: -2, lookX: -0.8, lookY: 0.35 }, scroll: { left: 90, right: 14, lookX: 0, lookY: 0.8 },
  drag: { left: 74, right: 18, lean: -6, lookX: -0.75, lookY: 0.1 }, draw: { left: 74, right: 18, lean: -6, lookX: -0.75, lookY: 0.1 }, wait: { mask: 0, under: 0, light: -1, left: 6, right: 18, lookX: -0.55, lookY: 0.7, smile: 0.3, eyes: 0.8 },
  oops: { mask: 0, under: 0, left: 80, right: 80, lookX: 0, lookY: 0.1, awe: 1, open: 0.42, smile: -0.4, light: -1 }, offline: { mask: 0, under: 0, left: 24, right: 24, lookX: 0.7, lookY: -0.85, smile: -0.7, light: -1 },
}
export function still(m: Mood, voice = 0, job: Job = 'look'): { pose: Pose; glow: number } {
  switch (m) {
    case 'asleep': return { pose: pose({ eyes: 0, lean: 3 }), glow: 0 }
    case 'listening': return { pose: pose({ left: 118, lean: -4.5, lookX: -0.35, awe: 0.8, curl: 8 }), glow: 0.5 + 0.5 * voice }
    case 'working': return { pose: pose({ mask: 1, under: 1, left: 38, right: 16, lookX: 0.35, lookY: 0.3, light: 0.66, t: 0.9, ...AT_WORK[job] }), glow: 0.5 }
    case 'waiting': return { pose: pose({ right: 108, lean: 3.5, awe: 0.6 }), glow: 0.4 }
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
    const quiet = calm(), { pose: p, glow } = quiet ? still(this.mood, this.voice, this.spirit.job) : this.spirit.frame(now, this.mood, this.voice), { g, side } = this, wide = side * (1 + 2 * AIR)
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
