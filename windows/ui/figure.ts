// OpenDive itself: a fluffy little diver. Its fur was painted hair by hair beforehand, see scripts/figure.swift. Here the painted parts get
// the colours you have chosen and are put together, exactly as in native/Figure.swift on the Mac. How it moves is in spirit.ts.

type Pen = CanvasRenderingContext2D
/** From dark to light: the fur, the frame of the mask, the glass, and the fur of its face. And the edge of the bubbles it breathes out. */
export interface Wear { fur: number[]; rim: number[]; glass: number[]; face?: number[]; air?: number }
export const WEARS: Record<string, Wear> = {
  cream: { fur: [0x8A5638, 0xC08A63, 0xE2B48C, 0xF2CDA8, 0xFBE2C8, 0xFFF5E9], rim: [0x4A2A1C, 0x7E4B32, 0xA96B48, 0xD29A74, 0xF6E0CC], glass: [0x5A3524, 0xA8714F, 0xE8BE9A, 0xFFF6EC], face: [0xB58F78, 0xDCC3B2, 0xF3E7DC, 0xFCF7F2, 0xFFFFFE], air: 0xC98B62 },
  snow: { fur: [0x8E857F, 0xBDB4AD, 0xDED7D1, 0xF1EDE9, 0xFBF9F7, 0xFFFFFF], rim: [0x7A4228, 0xB86C47, 0xE0946C, 0xF3BE9F, 0xFFEBDD], glass: [0x4B4643, 0x857C76, 0xC9C0B9, 0xFBF8F5], face: [0xBE8A6C, 0xE2B596, 0xF6D5BD, 0xFFE8D8, 0xFFF6EE], air: 0xA79A90 },
  lagoon: { fur: [0x00424F, 0x006E7C, 0x0098A0, 0x18C0B8, 0x62E0CE, 0xC8FBEC], rim: [0xA83A12, 0xEE6A2C, 0xFF8F4D, 0xFFB684, 0xFFE6D2], glass: [0x0B4C78, 0x1D90CC, 0x77DCFF, 0xE8FBFF] },
  violet: { fur: [0x2A1080, 0x4B25C0, 0x6C40EE, 0x8F67FF, 0xB79AFF, 0xE6DBFF], rim: [0x0B7C74, 0x18B8A6, 0x3FDCC4, 0x8CF2DD, 0xE0FFF7], glass: [0x2C1C8C, 0x5C5CE6, 0x9FC2FF, 0xEFF6FF] },
  rose: { fur: [0x7E0B54, 0xB81C7E, 0xE63D9E, 0xFF6BB8, 0xFFA0D0, 0xFFDCEF], rim: [0x3A2AA8, 0x5D4BE0, 0x8272FF, 0xAEA2FF, 0xE8E4FF], glass: [0x40208C, 0x7E50E0, 0xC9A8FF, 0xF6EEFF] },
  coral: { fur: [0x8A1220, 0xC62A30, 0xF24B45, 0xFF7562, 0xFFA48C, 0xFFDCCB], rim: [0x07597E, 0x0E8FC0, 0x2FB9E6, 0x7FDDF8, 0xDDF8FF], glass: [0x0A3C80, 0x1C7FD0, 0x72D2FF, 0xE6FAFF] },
  graphite: { fur: [0x11151D, 0x272E3A, 0x434C5B, 0x667184, 0x97A2B3, 0xDCE3EC], rim: [0x8C6A00, 0xD8A800, 0xFFCF1F, 0xFFE169, 0xFFF6CC], glass: [0x10253F, 0x2C5A86, 0x7FB2DC, 0xE9F6FF] },
}
/** The fur of its face, and where that is rosy. */
const PALE = [0x7F92C9, 0xAEBDE4, 0xD9E1F5, 0xF6F4F3, 0xFFFEFC], BLUSH = [0xC25F86, 0xEE7F9C, 0xFF9BAA, 0xFFB4BB, 0xFFD6D6]
export const rgba = (hex: number, a = 1) => `rgba(${hex >> 16 & 255},${hex >> 8 & 255},${hex & 255},${a})`
/** 256 steps from the first colour to the last, three numbers each. */
function steps(all: number[]): Uint8Array {
  const out = new Uint8Array(768)
  for (let i = 0; i < 256; i++) {
    const x = i / 255 * (all.length - 1), k = Math.min(all.length - 2, Math.floor(x)), f = x - k
    ;[16, 8, 0].forEach((s, n) => { out[i * 3 + n] = Math.round((all[k] >> s & 255) * (1 - f) + (all[k + 1] >> s & 255) * f) })
  }
  return out
}

/** Each part with the box it was cut out of, in a space of 100 by 100, as in scripts/figure.swift. */
export const PARTS = { body: [10, 5, 80, 95], left: [5, 50, 35, 40], right: [60, 50, 35, 40], curl: [35, 0, 30, 25], rim: [15, 35, 70, 30], pane: [25, 35, 50, 30], gleam: [25, 35, 50, 30], snorkel: [75, 0, 15, 55] } as const
type Part = keyof typeof PARTS
type Maps = Record<Part, ImageData>
export type Dyed = Record<Part, { image: OffscreenCanvas; box: [number, number, number, number] }> & { wear: Wear }

const maps = new Map<string, Promise<Maps>>()
const canvas = (w: number, h: number) => { const c = new OffscreenCanvas(Math.max(1, w), Math.max(1, h)); return [c, c.getContext('2d') as unknown as Pen] as const }
/** The painted parts are maps: red says how light a place is, green how much of the second material it has, and blue how rosy it is. */
function read(size: string): Promise<Maps> {
  const known = maps.get(size)
  if (known) return known
  const p = Promise.all((Object.keys(PARTS) as Part[]).map(async k => {
    const file = await (await fetch(`art/${k}-${size}.png`)).blob(), i = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const [, g] = canvas(i.width, i.height)
    g.drawImage(i, 0, 0)
    return [k, g.getImageData(0, 0, i.width, i.height)] as const
  })).then(l => Object.fromEntries(l) as Maps)
  maps.set(size, p)
  return p
}
function dye(map: ImageData, k: Part, w: Wear): OffscreenCanvas {
  const first = steps(k === 'rim' || k === 'snorkel' ? w.rim : w.fur), second = steps(k === 'body' ? w.face ?? PALE : k === 'gleam' ? [0xFFFFFF, 0xFFFFFF] : w.glass), third = steps(BLUSH)
  const from = map.data, [c, g] = canvas(map.width, map.height), out = g.createImageData(map.width, map.height), to = out.data
  for (let i = 0; i < from.length; i += 4) {
    if (!from[i + 3]) continue
    const light = from[i] * 3, other = from[i + 1] / 255, rosy = from[i + 2] / 255
    for (let n = 0; n < 3; n++) to[i + n] = first[light + n] * (1 - other) + (second[light + n] * (1 - rosy) + third[light + n] * rosy) * other
    to[i + 3] = from[i + 3]
  }
  g.putImageData(out, 0, 0)
  return c
}
const made: { key: string; dyed: Promise<Dyed> }[] = []
/** All parts in one set of colours, exactly as large as they are shown. Made once for every size and colour that is on the screen. */
export function parts(w: Wear, side: number, scale: number): Promise<Dyed> {
  const px = Math.max(8, Math.round(side * scale)), key = `${px} ${w.fur[2]}`, known = made.find(m => m.key === key)
  if (known) return known.dyed
  const unit = px / 100
  const dyed = read(px > 240 ? 'large' : 'small').then(all => Object.assign(Object.fromEntries((Object.keys(PARTS) as Part[]).map(k => {
    const [x, y, wide, high] = PARTS[k], full = dye(all[k], k, w), [c, g] = canvas(Math.ceil(wide * unit), Math.ceil(high * unit))
    g.imageSmoothingQuality = 'high'
    g.drawImage(full as unknown as CanvasImageSource, 0, 0, wide * unit, high * unit)
    return [k, { image: c, box: [x, y, c.width / unit, c.height / unit] }]
  })), { wear: w }) as unknown as Dyed)
  made.push({ key, dyed }); if (made.length > 14) made.shift()
  return dyed
}

/** One moment. */
export interface Pose {
  /** Where it looks, from -1 to 1. */
  lookX: number; lookY: number
  /** How far it is from its place, up being less than 0, how far it leans in degrees, and how wide and high it is just now. */
  x: number; y: number; lean: number; wide: number; high: number
  /** How far its arms are raised, and which way its curl swings, in degrees. */
  left: number; right: number; curl: number
  /** The mask: 0 on its forehead, 1 over its eyes. The snorkel: 1 is there. */
  mask: number; under: number
  /** 0 is closed, 1 is open. From 0.5 on `joy` its eyes laugh. `awe` makes them larger. */
  eyes: number; joy: number; awe: number
  /** -1 sad, 1 happy, and how far its mouth is open. */
  smile: number; open: number
  /** A light that runs over the glass, from 0 to 1, and seconds, for the bubbles. */
  light: number; t: number
  /** It comes up out of what it stands on, so what is below that is not drawn. */
  rising: boolean
}
export const pose = (o: Partial<Pose> = {}): Pose => ({ lookX: 0, lookY: 0, x: 0, y: 0, lean: 0, wide: 1, high: 1, left: 0, right: 0, curl: 0, mask: 0, under: 0, eyes: 1, joy: 0, awe: 0, smile: 1, open: 0, light: -1, t: 0, rising: false, ...o })
/** Where it stands. */
const FLOOR = 98, RAD = Math.PI / 180

const oval = (g: Pen, x: number, y: number, w: number, h: number) => { g.beginPath(); g.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, 2 * Math.PI) }
export function shade(g: Pen, x: number, y: number, from: number, to: number, stops: [number, string][]) { const s = g.createRadialGradient(x, y, from, x, y, to); for (const [at, c] of stops) s.addColorStop(at, c); return s }
const DARK = 'rgb(26,33,64)'

export function draw(g: Pen, side: number, p: Pose, d: Dyed, shadow = 1) {
  g.save()
  g.scale(side / 100, side / 100)
  // On the ground: smaller and paler the higher it jumps.
  const up = Math.max(0, Math.min(1, -p.y / 26))
  if (shadow > 0) {
    const r = 29 - 9 * up
    g.save(); g.translate(50 + p.x * 0.7, FLOOR - 0.4); g.scale(1, 0.16)
    g.fillStyle = shade(g, 0, 0, 0, r, [[0, 'rgba(0,0,0,0.34)'], [0.5, 'rgba(0,0,0,0.18)'], [1, 'rgba(0,0,0,0)']]); oval(g, -r, -r, r * 2, r * 2); g.fill(); g.restore()
  }
  if (p.rising) { g.beginPath(); g.rect(-80, -120, 260, 120 + FLOOR); g.clip() }
  g.translate(50 + p.x, FLOOR + p.y); g.rotate(p.lean * RAD); g.scale(p.wide, p.high); g.translate(-50, -FLOOR)
  const put = (k: Part) => { const q = d[k]; g.drawImage(q.image as unknown as CanvasImageSource, ...q.box) }
  const turned = (x: number, y: number, by: number, k: Part) => { g.save(); g.translate(x, y); g.rotate(by * RAD); g.translate(-x, -y); put(k); g.restore() }

  if (p.under > 0.01) { g.save(); g.globalAlpha *= Math.min(1, p.under * 1.6); g.translate(2.6 * p.lookX, 26 * (1 - p.under)); put('snorkel'); g.restore() }
  turned(49.8, 19, p.curl, 'curl')
  put('body')
  face(g, p, d.wear)

  // The mask. It is on its head, so it turns with it.
  const m = Math.max(0, Math.min(1.1, p.mask)), all = g.globalAlpha
  g.save()
  g.translate(50 + 3.6 * p.lookX, 25 + 19.6 * m + 2.2 * p.lookY); g.rotate(-2.6 * (1 - m) * RAD); g.scale(0.88 + 0.06 * m, 0.84 + 0.34 * m); g.translate(-50, -50)
  g.globalAlpha = all * 0.24; g.fillStyle = shade(g, 50, 53, 6, 20, [[0, rgba(d.wear.fur[0], 0.9)], [1, rgba(d.wear.fur[0], 0)]]); oval(g, 30, 45, 40, 17); g.fill()
  // Over its eyes the glass is clear.
  g.globalAlpha = all * (1 - 0.74 * Math.min(1, m)); put('pane')
  if (p.light > 0 && p.light < 1) { g.globalAlpha = all; streak(g, d.pane, 26 + 50 * p.light) }
  g.globalAlpha = all * (1 - 0.55 * Math.min(1, m)); put('gleam'); g.globalAlpha = all; put('rim')
  g.restore()

  turned(29.5, 61, p.left, 'left'); turned(70.5, 61, -p.right, 'right')
  // Out of the snorkel.
  if (p.under > 0.6) for (let n = 0; n < 3; n++) {
    const u = (p.t * 0.62 + n / 3) % 1
    g.save(); g.globalAlpha = all * Math.min(1, u * 7) * Math.min(1, (1 - u) * 3) * (p.under - 0.6) / 0.4
    bubble(g, 83.4 + 2.6 * p.lookX + 2.4 * Math.sin(p.t * 2.1 + n * 2), 1 - 24 * u, 3.6 + 2.6 * ((n * 0.618) % 1) + 1.6 * u, [16, 8, 0].map(s => (d.wear.air ?? 0x409EFF) >> s & 255) as [number, number, number]); g.restore()
  }
  g.restore()
}
let film: readonly [OffscreenCanvas, Pen] | null = null
/** The light that runs over the glass, only where there is glass. */
function streak(g: Pen, pane: Dyed['pane'], x: number) {
  const { image: i, box: [bx, by, bw, bh] } = pane
  if (!film || film[0].width !== i.width || film[0].height !== i.height) film = canvas(i.width, i.height)
  const [c, f] = film
  f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = 'copy'; f.drawImage(i as unknown as CanvasImageSource, 0, 0)
  f.globalCompositeOperation = 'source-in'; f.setTransform(i.width / bw, 0, 0, i.height / bh, -bx * i.width / bw, -by * i.height / bh)
  f.fillStyle = 'rgba(255,255,255,0.62)'; f.beginPath(); f.moveTo(x + 5, 38); f.lineTo(x + 12, 38); f.lineTo(x + 3, 62); f.lineTo(x - 4, 62); f.closePath(); f.fill()
  g.drawImage(c as unknown as CanvasImageSource, bx, by, bw, bh)
}
/** Its eyes, its mouth and its cheeks lie on a round head: they turn with it. */
function face(g: Pen, p: Pose, w0: Wear) {
  const turn = p.lookX * 0.20, nod = p.lookY * 0.15, round = 25, all = g.globalAlpha
  const at = (side: number, y: number) => ({ x: 50 + round * Math.sin(side + turn), y: y + round * Math.sin(nod), wide: Math.cos(side + turn) / Math.cos(side) })
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = DARK
  if (p.joy > 0) for (const s of [-1, 1]) {
    const q = at(s * 0.72, 51.4)
    g.globalAlpha = all * 0.5 * Math.min(1, p.joy); g.fillStyle = shade(g, q.x, q.y, 0, 5.4, [[0, 'rgb(255,115,140)'], [1, 'rgba(255,115,140,0)']]); oval(g, q.x - 5.4, q.y - 3.8, 10.8, 7.6); g.fill(); g.globalAlpha = all
  }
  for (const s of [-1, 1]) {
    // Under the mask they are a little closer together.
    const q = at(s * (0.511 - 0.05 * p.mask), 44.4), r = 3.7 * (1 + 0.14 * p.awe), w = r * q.wide
    g.lineWidth = 1.75
    if (p.joy > 0.5) { g.beginPath(); g.moveTo(q.x - w * 0.95, q.y + 1.3); g.quadraticCurveTo(q.x, q.y - 6.4, q.x + w * 0.95, q.y + 1.3); g.stroke(); continue }
    const open = p.eyes * (1 - p.joy)
    if (open < 0.16) { g.beginPath(); g.moveTo(q.x - w * 0.9, q.y + 0.2); g.quadraticCurveTo(q.x, q.y + 4.4, q.x + w * 0.9, q.y + 0.2); g.stroke(); continue }
    g.save()
    g.translate(q.x, q.y + 1.2 * (1 - open)); g.scale(w / 3.7, r / 3.7 * open)
    // The fur around it is a little darker.
    g.fillStyle = shade(g, 0, 0.9, 2, 6.3, [[0, rgba((w0.face ?? PALE)[0], 0.34)], [1, rgba((w0.face ?? PALE)[0], 0)]]); oval(g, -6.3, -6, 12.6, 14); g.fill()
    g.fillStyle = shade(g, 0, 2.8, 0, 5.4, [[0, 'rgb(58,70,102)'], [0.55, 'rgb(16,19,31)'], [1, 'rgb(5,6,11)']]); oval(g, -3.7, -4.22, 7.4, 8.44); g.fill()
    // The light in it stays where the lamp is, so it moves a little against the eye.
    g.fillStyle = 'rgba(255,255,255,0.97)'; oval(g, -2.07 - 0.5 * p.lookX, -2.96 - 0.4 * p.lookY, 2.66, 2.66); g.fill()
    g.fillStyle = 'rgba(255,255,255,0.55)'; oval(g, 0.81 - 0.3 * p.lookX, 1.26, 1.26, 1.26); g.fill()
    g.restore()
  }
  // Below the mask there is still a smile.
  const q = at(0, 49.4 + 4.6 * p.mask), w = (3.5 + 0.5 * p.open) * q.wide, s = p.smile
  g.beginPath()
  if (p.open < 0.06) {
    g.lineWidth = 1.15; g.moveTo(q.x - w, q.y + 1.2 - 1.2 * s); g.bezierCurveTo(q.x - w * 0.55, q.y + 1.2 + 1.7 * s, q.x + w * 0.55, q.y + 1.2 + 1.7 * s, q.x + w, q.y + 1.2 - 1.2 * s); g.stroke()
    return
  }
  const deep = 1.6 + 6.4 * Math.min(1, p.open)
  const mouth = new Path2D(); mouth.moveTo(q.x - w, q.y - 0.2); mouth.quadraticCurveTo(q.x, q.y + 0.9, q.x + w, q.y - 0.2); mouth.bezierCurveTo(q.x + w * 0.95, q.y + deep, q.x - w * 0.95, q.y + deep, q.x - w, q.y - 0.2)
  g.fillStyle = 'rgb(84,15,43)'; g.fill(mouth)
  g.save(); g.clip(mouth); g.fillStyle = 'rgb(255,122,143)'; oval(g, q.x - w * 0.72, q.y + deep * 0.42, w * 1.44, deep * 0.8); g.fill(); g.restore()
  g.lineWidth = 0.9; g.stroke(mouth)
}
/** Its head in one colour, for the taskbar, in a box of 100 by 100: a curl, a fluffy head, and in the face two eyes. At work it wears its mask. */
export function plain(g: Pen, side: number, color: string, works = false) {
  g.save(); g.scale(side / 100, side / 100); g.fillStyle = color
  const h = new Path2D()
  h.moveTo(44, 20); h.bezierCurveTo(42, 8, 52, 1, 66, 2); h.bezierCurveTo(58, 7, 57, 14, 60, 20); h.bezierCurveTo(82, 22, 95, 38, 95, 58); h.bezierCurveTo(95, 84, 76, 97, 50, 97); h.bezierCurveTo(24, 97, 5, 84, 5, 58); h.bezierCurveTo(5, 38, 20, 22, 44, 20); h.closePath()
  if (works) h.roundRect(15, 44, 70, 30, 14); else h.ellipse(50, 62.5, 31, 22.5, 0, 0, 2 * Math.PI)
  g.fill(h, 'evenodd')
  for (const x of [36, 64]) { oval(g, x - 6, (works ? 59 : 60) - 7.5, 12, 15); g.fill() }
  g.restore()
}
/** A drop of air in water: a thin edge and two lights. Over a page, which is often white, it needs a colour to be seen. */
export function bubble(g: Pen, x: number, y: number, s: number, edge?: [number, number, number]) {
  const c = (a: number) => (edge ? `rgba(${edge.join(',')},${a})` : `rgba(255,255,255,${a})`), all = () => oval(g, x - s / 2, y - s / 2, s, s)
  g.fillStyle = shade(g, x, y, 0, s / 2, [[0, 'rgba(255,255,255,0.06)'], [0.5, 'rgba(255,255,255,0.10)'], [1, 'rgba(255,255,255,0.42)']]); all(); g.fill()
  if (edge) { g.fillStyle = shade(g, x, y, s * 0.2, s * 0.5, [[0, c(0.04)], [1, c(0.38)]]); all(); g.fill() }
  g.strokeStyle = edge ? c(0.85) : c(0.62); g.lineWidth = edge ? Math.max(0.7, s * 0.09) : Math.max(0.4, s * 0.07); all(); g.stroke()
  g.fillStyle = 'rgba(255,255,255,0.9)'; oval(g, x - s * 0.28, y - s * 0.32, s * 0.24, s * 0.2); g.fill()
}
