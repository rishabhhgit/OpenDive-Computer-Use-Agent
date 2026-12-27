import { answer, blocks, copier } from './answer.ts'
import { senses } from './air.ts'
import { card, fresh, headline, hint, mood, phase, question, spirit as feels, working, type Board, type Review } from './board.ts'
import { act, bridge } from './bridge.ts'
import { fill, h, own, type Kid } from './dom.ts'
import { draw as paint, parts, pose, WEARS, type Pose } from './figure.ts'
import { cross, icon, main, ring, sign, wear, wide } from './look.ts'
import { Life, species } from './pet.ts'
import { Diver, party, Perch } from './petviews.ts'
import { calm, Logo, Spirit } from './spirit.ts'
import * as mic from './mic.ts'

// The floating part: OpenDive itself, and under it a small bar of glass that says in one line what is going on. That is all there is until there is
// something to say. Then a card opens at the bar. This page covers the whole screen and is empty everywhere else, where clicks go to the app behind.
// So whatever opens, moves or swims does it on one page, without a window that has to follow. The same as Orb, Cards, Overlay and Drawings on the Mac.

/** The logo, how far it reaches over the bar, and how high both are together. */
const LOGO = 64, LAP = 3, BAR = 38, HIGH = LOGO + BAR - LAP, CARD = 400, GAP = 8
let b: Board = fresh()
/** On a second screen this page is only there to be drawn on. */
const ONLY_INK = location.search === '?ink'
let drawsHere = true
const root = document.documentElement, stage = document.getElementById('stage')!, ink = document.getElementById('ink')!, orb = document.getElementById('orb')!, body = document.getElementById('body')!, lift = document.getElementById('lift')!
const spirit = new Spirit(), logo = new Logo(LOGO, spirit), life = new Life(), perch = new Perch(life), diver = new Diver(life)

// ---------- movement ----------
/** The springs of the Mac app, as curves that the graphics card can follow by itself. */
function spring(seconds: number, bounce: number): string {
  const z = 1 - bounce, w = 2 * Math.PI / seconds, d = w * Math.sqrt(1 - z * z), long = 7 / (z * w), at = (t: number) => 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + z * w / d * Math.sin(d * t))
  return `${Math.round(long * 1000)}ms linear(${Array.from({ length: 41 }, (_, i) => (i === 40 ? 1 : +at(long * i / 40).toFixed(4))).join(', ')})`
}
for (const [name, s, k] of [['glide', 0.4, 0.18], ['card-glide', 0.38, 0.18], ['rise', 0.42, 0.3], ['release', 0.3, 0.4]] as const) root.style.setProperty(`--${name}`, spring(s, k))

// ---------- where it is ----------
let work = { x: 0, y: 0, w: innerWidth, h: innerHeight }, at = { x: innerWidth / 2, y: 8 }, above = false, room = 520, toLeft = 700, toRight = 700
/** The logo and its bar never leave the screen. */
const inside = (p: { x: number; y: number }) => ({ x: Math.round(Math.max(work.x + 40, Math.min(p.x, work.x + work.w - 40))), y: Math.round(Math.max(work.y + 2, Math.min(p.y, work.y + work.h - HIGH - 6))) })
function arrange() {
  const down = work.y + work.h - (at.y + HIGH) - GAP - 8, up = at.y - work.y - GAP - 8
  // It does not turn back and forth when it is moved around the middle.
  above = down < (above ? 380 : 320) && up > down
  room = Math.floor(Math.max(160, Math.min(560, above ? up : down)) / 20) * 20
  toLeft = at.x - work.x; toRight = work.x + work.w - at.x
  orb.style.transform = `translate(${at.x}px, ${at.y}px)`
}

// ---------- the bar ----------
let draft = '', extra = 0, field: HTMLTextAreaElement | null = null
const pen = new OffscreenCanvas(1, 1).getContext('2d')!
const words = (t: string) => { pen.font = `500 14px ${getComputedStyle(document.body).fontFamily}`; return Math.ceil(pen.measureText(t).width) + 1 }
/** You can write in it now. */
const typing = () => b.writing && !b.mic && ['idle', 'working'].includes(phase(b))
const composing = () => typing() && !!draft.trim()
function send() { const t = draft.trim(); write(''); if (t) act('typed', t) }
function write(t: string) { draft = t; if (field && field.value !== t) field.value = t; act('draft', t); render() }
/** The logo was clicked. */
function press() {
  spirit.hop()
  switch (phase(b)) { case 'starting': return; case 'stuck': return act('again'); case 'setup': return act('page', 'setup'); default: act('mic', b.mic ? 'off' : 'on') }
}
/** The words in the bar were clicked. */
function open() { switch (phase(b)) { case 'idle': case 'working': case 'listening': return act('typing'); case 'setup': return act('page', 'setup'); case 'stuck': return act('again') } }
/** One black button. What it does follows from what is going on. */
function action(): Kid {
  const p = phase(b)
  if (p === 'starting') return h('span', { key: 'spin', class: 'spin' }, ring(16))
  if (p === 'stuck') return main('again', 'Try again', () => act('again'))
  if (p === 'setup') return main('right', 'Finish the setup', () => act('page', 'setup'))
  if (composing()) return main('up', 'Send', send)
  if (p === 'idle') return main('mic', 'Talk', () => act('mic', 'on'))
  if (p === 'listening') return main('stop', 'Stop listening', () => act('mic', 'off'))
  return main('stop', 'Stop', () => act('stop'))
}
function bar(): Kid {
  const p = phase(b), text = headline(b), writes = typing(), ears = p === 'working' && !composing(), w = writes ? 384 : Math.min(384, Math.max(168, words(text) + (ears ? 114 : 84)))
  const slide = Math.max(0, w / 2 + 8 - toLeft) - Math.max(0, w / 2 + 8 - toRight), free = `${w - (ears ? 112 : 82)}px`
  // Text is laid out once, at its final width, and only the glass around it moves.
  return h('div', { key: 'bar', class: 'bar glass solid', style: { width: `${w}px`, height: `${BAR + extra}px`, transform: `translateX(${slide - w / 2}px)` } },
    h('div', { class: 'line' },
      cross('Hide', () => act('hide'), 22),
      h('div', { class: 'words', title: writes ? '' : p === 'idle' || p === 'working' ? 'Click to type' : text, onclick: writes ? null : open },
        writes ? h('textarea', { key: 'field', class: 'melt', leave: 120, rows: 1, style: { width: free }, placeholder: hint(b), 'aria-label': hint(b), spellcheck: 'false', made: (e: HTMLTextAreaElement) => { field = e; e.value = draft; requestAnimationFrame(() => e.focus()) },
          oninput: () => write(field!.value), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } } })
          : h('span', { key: text, class: `tick${p === 'idle' ? ' quiet' : ''}`, leave: 130, style: { 'max-width': free } }, text)),
      ears && icon(b.mic ? 'mic' : 'mute', b.mic ? 'Stop listening' : 'Talk', () => act('mic', b.mic ? 'off' : 'on'), 26, { key: 'ears', class: `ears${b.mic ? ' on' : ''}` }),
      action()))
}
function head(): Kid[] {
  const p = phase(b), turned = toRight < 100, aside = 52 + (species(b.me.pet)?.wide ?? 0), talk = ['setup', 'stuck', 'starting'].includes(p) ? 'OpenDive' : b.mic ? 'Stop listening' : 'Talk'
  return [
    h('button', { key: 'logo', type: 'button', class: 'head solid', title: talk, 'aria-label': talk, onclick: press }, own(logo.canvas)),
    // Beside the logo. At the edge of the screen it moves in front of it, so that it can always be seen.
    h('div', { key: 'gear', class: `gear glass${b.over ? ' on solid' : ''}`, style: { left: `${turned ? Math.min(38, toRight - 34) : Math.max(-64, 8 - toLeft)}px` } }, icon('gear', 'Settings', () => act('page', 'settings'), 26)),
    // Near the right edge the pet has its place on the other side.
    b.me.pet && own(perch.canvas, { key: 'pet', class: 'perch solid', title: b.me.name || 'Click for a trick', style: { left: `${(turned ? -32 - aside : 32 + aside - 64.4).toFixed(1)}px`, top: `${LOGO - LAP - 73.6}px` } }),
  ]
}

// ---------- cards ----------
const top = (close: string, shut: () => void, left: Kid, right?: Kid) => h('div', { class: 'top' }, h('div', { class: 'left' }, left), right, cross(close, shut))
const note = (text: string, problem: boolean, size = 14) => h('div', { class: 'note', style: { 'font-size': `${size}px` } }, problem && sign('!', 14), h('span', null, text))
const dismiss = () => act('dismiss')
function inner(): Kid[] {
  switch (card(b)) {
    case 'review': {
      const r = b.review!, left = Math.max(0, Math.ceil((r.until - Date.now()) / 1000))
      return [top('Cancel', () => act('review', 'no'), h('div', { style: { display: 'flex', gap: '12px', 'align-items': 'flex-start', 'min-width': 0 } },
        h('div', { class: 'count', 'aria-label': `${left} seconds left` }, h('span', { key: String(left) }, String(left))),
        h('div', { style: { 'padding-top': '5px', 'min-width': 0, 'overflow-wrap': 'anywhere' } }, h('div', { style: { 'font-size': '16px', 'font-weight': 600, 'line-height': 1.3 } }, r.text), h('div', { style: { 'font-size': '13px', color: 'var(--soft)', 'margin-top': '4px' } }, b.mic ? 'Goes ahead by itself. Say “no” to cancel.' : 'Goes ahead by itself unless you cancel.')))),
      // Doing nothing means it goes ahead, so the button you may need in a hurry is the strong one.
      h('div', { class: 'pair', style: { 'margin-top': '14px' } }, wide('Cancel', () => act('review', 'no'), 'strong'), wide('Do it now', () => act('review', 'yes')))]
    }
    case 'question': {
      const q = question(b)!, no = q.choices.find(c => ['deny', 'none', 'no'].includes(c.id)), narrow = q.choices.length > 3 || q.choices.some(c => words(c.title) * 1.06 + 28 > (376 - 8 * (q.choices.length - 1)) / q.choices.length)
      // The cross is the careful answer. If there is none, it calls the task off.
      return [top('Do not allow', () => (no ? act('answer', no.id) : act('stop')), h('div', { style: { 'font-size': '16px', 'font-weight': 600, 'line-height': 1.3, 'padding-top': '2px', 'overflow-wrap': 'anywhere' } }, q.title)),
        q.detail && h('div', { class: 'scroll', style: { 'max-height': `${Math.max(80, Math.min(200, room - 220))}px`, padding: '6px 18px', color: 'var(--body)', 'line-height': 1.45, 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere' } }, q.detail),
        b.notice && h('div', { style: { padding: '6px 18px 0' } }, note(b.notice, true, 13)),
        h('div', { class: `pair scroll${narrow ? ' stack' : ''}`, style: { 'padding-top': '10px', 'max-height': '226px' } }, ...q.choices.map((c, i) => wide(c.title, () => act('answer', c.id), i ? 'soft' : 'strong')))]
    }
    case 'answer': {
      const copy = copier(b.reply, t => act('copy', t), render), short = b.reply.length < 150 && !b.reply.includes('\n')
      // One or two lines need no line of their own for the buttons.
      return [...(short ? [top('Close', dismiss, h('div', { style: { padding: '2px 0', 'min-width': 0 } }, blocks(b.reply)), copy), h('div', { style: { height: '14px' } })]
        : [top('Close', dismiss, h('div', { class: 'title' }, ...(working(b) ? [ring(13), 'Writing'] : [sign('check', 13, 3.2), 'Done'])), copy), answer(b.reply, room - 40)]),
      b.notice && h('div', { style: { padding: '0 18px 14px' } }, note(b.notice, b.status === 'error', 13))]
    }
    case 'notice': return [top('Close', dismiss, h('div', { style: { 'padding-top': '3px', 'min-width': 0 } }, note(b.notice, b.status === 'error' || phase(b) === 'stuck'))), h('div', { style: { height: '14px' } })]
    case 'drawn': return [top('Clear the drawings', () => act('clear'), h('span', { style: { 'font-weight': 500 } }, 'Drawn on the screen')), h('div', { style: { height: '12px' } })]
    default: return []
  }
}
/** The edge of the card is the time that is left. It burns down from the top on both sides. */
function burn(r: Review, e: SVGSVGElement, w: number, high: number) {
  const i = 1.5, c = 22 - i, d = `M${w / 2} ${i}H${w - i - c}A${c} ${c} 0 0 1 ${w - i} ${i + c}V${high - i - c}A${c} ${c} 0 0 1 ${w - i - c} ${high - i}H${i + c}A${c} ${c} 0 0 1 ${i} ${high - i - c}V${i + c}A${c} ${c} 0 0 1 ${i + c} ${i}Z`
  if (!e.firstChild) {
    e.innerHTML = '<path opacity=".3"/><path pathLength="1" stroke-dasharray="1 1"/>'
    const left = Math.min(1, Math.max(0, (r.until - Date.now()) / (r.seconds * 1000)))
    ;(e.lastChild as SVGPathElement).animate([{ strokeDasharray: `${left} 1`, strokeDashoffset: -(1 - left) / 2 }, { strokeDasharray: '0 1', strokeDashoffset: -0.5 }], { duration: Math.max(1, r.until - Date.now()), fill: 'forwards' })
  }
  for (const p of e.children) if (p.getAttribute('d') !== d) p.setAttribute('d', d)
}
let sheet: HTMLElement | null = null, face: HTMLElement | null = null, fuse: SVGSVGElement | null = null
/** The card is as high as what is in it, and glides there. */
const grow = new ResizeObserver(() => fit())
function fit() { if (!sheet?.isConnected || !face) return; const high = Math.round(face.offsetHeight); if (sheet.style.height !== `${high}px`) sheet.style.height = `${high}px`; if (fuse?.isConnected && b.review) burn(b.review, fuse, CARD, high); check() }
function paper(): Kid {
  const k = b.up ? card(b) : null
  if (!k) return null
  const x = Math.max(work.x + CARD / 2 + 8, Math.min(at.x, work.x + work.w - CARD / 2 - 8)) - at.x
  return h('div', { key: 'card', class: `card glass solid${above ? ' above' : ''}`, leave: 140, made: (e: HTMLElement) => { sheet = e }, style: { left: `${x - CARD / 2}px`, [above ? 'bottom' : 'top']: `${above ? GAP + extra : HIGH + GAP + extra}px` } },
    h('div', { class: 'inner' }, h('div', { key: k === 'review' ? `review ${b.review!.until}` : k, class: 'face melt', leave: 120, made: (e: HTMLElement) => { face = e; grow.disconnect(); grow.observe(e) } }, ...inner())),
    b.review && h('span', { key: `burn ${b.review.until}`, html: '<svg class="burn"></svg>', made: (e: HTMLElement) => { fuse = e.firstElementChild as SVGSVGElement } }))
}

// ---------- everything together ----------
let tick = 0
function render() {
  wear(b.me.theme, b.me.glass === 'dark')
  arrange()
  if (!typing()) { field = null; extra = 0 }
  if (ONLY_INK) return draw()
  fill(body, [...head(), bar(), paper()])
  // A longer text makes the bar higher. Low on the screen it grows upwards.
  if (field) { const more = Math.max(0, Math.min(57, field.offsetHeight - BAR)); if (more !== extra) { extra = more; fill(body, [...head(), bar(), paper()]) } }
  lift.style.transform = above && extra ? `translateY(${-extra}px)` : ''
  body.classList.toggle('up', b.up); body.inert = !b.up
  logo.set(b.me.theme, feels(b)); spirit.show(b.up && b.seen)
  if (b.me.pet) perch.set(b.me, mood(b), out, b.up && b.seen)
  if (sheet?.isConnected) fit()
  clearTimeout(tick); if (b.review) tick = setTimeout(render, 250) as unknown as number
  if (out && (!working(b) || b.ask || b.review || !b.me.swims || !b.me.pet)) surface()
  draw(); check(); portrait()
}

// ---------- drawn on the screen ----------
const COLORS: Record<string, string> = { red: '#FF3B30', orange: '#FF9500', yellow: '#FFCC00', green: '#28CD41', blue: '#007AFF', purple: '#AF52DE', pink: '#FF2D55', white: '#FFFFFF', cyan: '#32ADE6' }
let clicks: { id: number; x: number; y: number }[] = [], count = 0
function draw() {
  if (!drawsHere) return fill(ink, [])
  const list: Kid[] = [h('div', { key: 'glow', class: `glow${working(b) ? ' on' : ''}`, html: '<i style="--to:180deg;left:0;right:0;top:0;height:16px"></i><i style="--to:90deg;left:0;top:0;bottom:0;width:16px"></i><i style="--to:0deg;left:0;right:0;bottom:0;height:16px"></i><i style="--to:270deg;right:0;top:0;bottom:0;width:16px"></i>' })]
  for (const s of b.shapes) {
    const x = Math.min(s.x, s.x2), y = Math.min(s.y, s.y2), w = Math.abs(s.x - s.x2), high = Math.abs(s.y - s.y2), turn = Math.atan2(s.y2 - s.y, s.x2 - s.x), tip = (k: number) => `M${s.x2} ${s.y2}L${s.x2 + Math.cos(turn + k) * 18} ${s.y2 + Math.sin(turn + k) * 18}`
    const path = s.kind === 'circle' ? `M${x} ${y + high / 2}a${w / 2} ${high / 2} 0 1 1 ${w} 0a${w / 2} ${high / 2} 0 1 1 ${-w} 0Z` : s.kind === 'box' ? `M${x + 9} ${y}h${w - 18}q9 0 9 9v${high - 18}q0 9 -9 9h${18 - w}q-9 0 -9 -9v${18 - high}q0 -9 9 -9Z` : s.kind === 'arrow' ? `M${s.x} ${s.y}L${s.x2} ${s.y2}${tip(2.6)}${tip(-2.6)}` : s.kind === 'line' ? `M${s.x} ${s.y}L${s.x2} ${s.y2}` : ''
    // A dark line below the coloured one, so it can be seen on any page.
    if (path) list.push(h('div', { key: `s${s.id}`, leave: 200, class: 'shape', html: `<svg class="shape"><path pathLength="1" d="${path}" stroke="rgb(0 0 0 / .35)" stroke-width="7"/><path pathLength="1" d="${path}" stroke="${COLORS[s.color] ?? COLORS.red}" stroke-width="4"/></svg>` }))
    const is = s.kind === 'note', arrow = s.kind === 'arrow', lx = is ? s.x : arrow ? s.x - 20 : x, ly = is ? s.y : arrow ? s.y + (s.y2 < s.y ? 8 : -42) : y + high + 10, over = is || arrow ? s.y : y - 10
    // Never beyond the edge of the screen, and above it if there is no room below.
    if (s.text) list.push(h('div', { key: `t${s.id}`, class: 'label', leave: 200, made: (e: HTMLElement) => requestAnimationFrame(() => { const r = e.getBoundingClientRect(), to = ly + r.height > innerHeight - 6 ? over - r.height : ly; e.style.left = `${Math.max(6, Math.min(lx, innerWidth - r.width - 6))}px`; e.style.top = `${Math.max(6, Math.min(to, innerHeight - r.height - 6))}px` }) }, s.text))
    list.push(h('button', { key: `x${s.id}`, class: 'wipe solid', title: 'Remove this drawing', 'aria-label': 'Remove this drawing', style: { left: `${Math.max(0, x - 16)}px`, top: `${Math.max(0, y - 16)}px` }, onclick: () => act('wipe', s.id) }, sign('close', 20, 3)))
  }
  if (!working(b) || b.ask) hand = null
  if (hand) list.push(h('div', { key: 'hand', class: 'hand', leave: 200, style: { transform: `translate(${hand.x}px, ${hand.y}px)` } }, h('span', { key: 'arrow', html: '<svg width="20" height="28" viewBox="-1.5 -1.5 20 28"><path d="M0 0V22L5.4 17.2L9.2 25.6L13.4 23.8L9.7 15.6H16.8Z"/></svg>' }), hand.writes && h('span', { key: 'write', class: 'writes', leave: 120 }, 'Typing')))
  for (const c of clicks) list.push(h('div', { key: `c${c.id}`, class: 'ripple', style: { left: `${c.x}px`, top: `${c.y}px` } }))
  fill(ink, list)
}
/** The agent's own cursor. You see where it moves, clicks and types, and never take it for yours. Its tip is exactly where the click goes. */
let hand: { x: number; y: number; writes: boolean } | null = null
function reach(to: { x: number; y: number } | null, writes = false) {
  const from = hand ?? { ...(pointer ?? { x: at.x, y: at.y + HIGH }), writes }, first = !hand
  hand = first ? from : { ...from, ...to, writes }; draw()
  // It appears at your pointer and goes from there.
  if (first && to) requestAnimationFrame(() => { if (hand) { hand = { ...to, writes }; draw() } })
}
/** Where the agent clicks: a ring closes in on it just before, then lets go. */
function point(x: number, y: number) { const c = { id: ++count, x, y }; clicks.push(c); draw(); setTimeout(() => { clicks = clicks.filter(o => o !== c); draw() }, 1100) }

// ---------- the pet on the open screen ----------
let out = false, leaving = 0, homing = false, next = { x: 0, y: 0 }
/** The agent is about to do something there. The pet swims along, next to the pointer. The first time it dives into the bar and comes out below. */
function swim(x: number, y: number) {
  if (ONLY_INK || !drawsHere || !b.up || !b.me.swims || !b.me.pet || calm()) return
  next = { x: x + 96 > innerWidth ? x - 46 : x + 46, y: y + 90 > innerHeight ? y - 40 : y + 40 }
  if (out) { homing = false; diver.goal = next; return }
  if (leaving) return
  life.play('dive')
  leaving = setTimeout(() => {
    leaving = 0
    if (!working(b)) return
    out = true; diver.goal = next; diver.start(perch.home, b.me); stage.append(diver.canvas); render()
  }, 330) as unknown as number
}
/** The pet comes home, because the work is done or needs you. */
function surface() {
  if (homing) return
  homing = true
  const from = performance.now(), step = () => {
    if (!homing) return
    diver.goal = perch.home
    if (!diver.there && performance.now() - from < 1600) return void setTimeout(step, 30)
    homing = false; out = false; diver.stop(); diver.canvas.remove(); render(); life.play('hello')
  }
  step()
}

// ---------- the pointer ----------
let native = -1000, pointer: { x: number; y: number } | null = null, taken = false, held: { x: number; y: number; from: { x: number; y: number }; id: number } | null = null, dragging = false
/** Clicks count only where something is drawn. Everywhere else they go to the app behind. */
function check() {
  if (held || dragging) return
  places()
  const e = pointer && b.up ? document.elementFromPoint(pointer.x, pointer.y) : pointer ? document.elementFromPoint(pointer.x, pointer.y)?.closest('.wipe') ?? null : null
  const on = !!e?.closest('.solid')
  if (on !== taken) { taken = on; act('solid', on) }
  hover((on && !e?.closest('.wipe')) || (b.over && !!pointer && near(pointer)))
}
/** Tells the app where it can be pressed, so that it can take a click before this page has answered. */
let told = ''
function places() {
  const all = b.up ? [...body.querySelectorAll('.solid')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) }).filter(r => r[2] > r[0]) : [], text = JSON.stringify(all)
  if (text !== told) { told = text; act('parts', all) }
}
body.addEventListener('transitionend', () => places())
/** What shows only while the pointer is here, the button for the settings, comes at once. It goes a moment after the pointer: between it and the logo or the bar there is a gap, and it must not vanish while you are on your way to it. */
let going = 0
function hover(on: boolean) {
  if (!on && b.over && b.up) { going ||= setTimeout(() => { going = 0; over(false) }, 400) as unknown as number; return }
  clearTimeout(going); going = 0; over(on)
}
function over(on: boolean) { if (on !== b.over) { b = { ...b, over: on }; act('over', on); render() } }
/** Around that button. Clicks there still go to the app behind. */
function near(p: { x: number; y: number }) { const r = body.querySelector('.gear')?.getBoundingClientRect(); return !!r && p.x > r.left - 14 && p.x < r.right + 14 && p.y > r.top - 14 && p.y < r.bottom + 14 }
function moved(p: { x: number; y: number } | null) {
  pointer = p; perch.pointer = p
  const way = p && { dx: p.x - at.x, dy: p.y - at.y - LOGO / 2 }
  spirit.look(b.up && way && Math.hypot(way.dx, way.dy) < 260 ? way : null)
  check()
}
/** It can be taken anywhere and moved. A short press stays a press. */
stage.addEventListener('pointerdown', e => {
  const t = e.target as Element
  if (e.button !== 0 || !t.closest('#orb .solid') || t.closest('textarea')) return
  if (t.closest('.head')) spirit.hold(true)
  // The scroll bar of a long answer.
  const s = t.closest<HTMLElement>('.scroll'); if (s && e.offsetX > s.clientWidth && t === s) return
  held = { x: e.screenX, y: e.screenY, from: { ...at }, id: e.pointerId }
})
addEventListener('pointermove', e => {
  if (!held) { native = performance.now(); return moved({ x: e.clientX, y: e.clientY }) }
  const dx = e.screenX - held.x, dy = e.screenY - held.y
  if (!dragging && Math.hypot(dx, dy) < 4) return
  if (!dragging) { dragging = true; stage.setPointerCapture(held.id); root.classList.add('moving') }
  const was = at.x
  at = inside({ x: held.from.x + dx, y: held.from.y + dy })
  if (at.x !== was || true) spirit.push(at.x - was)
  render()
})
function release(e: PointerEvent) {
  spirit.hold(false)
  if (!held) return
  held = null
  if (dragging) { dragging = false; root.classList.remove('moving'); act('spot', [(at.x - work.x) / work.w, (at.y - work.y) / work.h]); addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 0) }
  moved({ x: e.clientX, y: e.clientY })
}
/** The end of a move is not a press. */
const stop = (e: Event) => { e.stopPropagation(); e.preventDefault() }
addEventListener('pointerup', release); addEventListener('pointercancel', release)
// There is no 'pointerleave' here on purpose. Windows reports one by mistake just when this page begins to take clicks, and then the click would go to the app behind. The app tells where the pointer really is.
addEventListener('contextmenu', e => { e.preventDefault(); if ((e.target as Element).closest('#orb')) act('menu', (e.target as Element).closest('.perch') ? 'pet' : 'bar') })
addEventListener('click', e => { const a = (e.target as Element).closest('a'); if (a) { e.preventDefault(); act('link', a.href) } })
addEventListener('keydown', e => {
  // An input method, for example for Hindi, closes its list with Esc.
  if (e.key !== 'Escape' || e.isComposing) return
  if (draft) { write('') } else act('escape', b.writing ? 'writing' : 'card')
})

const sense = senses(spirit, life)
bridge.on(m => {
  if ('board' in m) { b = { ...b, ...m.board, over: b.over }; return render() }
  if ('place' in m) { const [x, y, w, high] = m.place.work; drawsHere = m.place.ink; work = { x, y, w, h: high }; if (!held) { const s = m.place.spot; at = inside(s ? { x: x + s[0] * w, y: y + s[1] * high } : { x: x + w / 2, y: y + 8 }) } return render() }
  if ('ears' in m) { if (ONLY_INK) return; if (m.ears === 'start') void mic.start(); else mic.stop(); return }
  // While Windows tells this page directly where the pointer is, what comes by way of the app is older. It would let go of the mouse just before a click.
  if ('pointer' in m) return held || (m.pointer && performance.now() - native < 120) ? undefined : moved(m.pointer && { x: m.pointer[0], y: m.pointer[1] })
  const { play, x = 0, y = 0 } = m
  if (play === 'level') { logo.voice = perch.voice = m.level ?? 0; return }
  if (play === 'rise') { spirit.rise(); life.play('hello') }
  if (play === 'hop') { spirit.hop(); life.play('hello') }
  if (play === 'cheer') { spirit.cheer(); life.play('cheer') }
  if (play === 'shake') { spirit.shake(); life.play('no') }
  if (play === 'look') life.play('look')
  sense(play, m.text)
  if (play === 'treat') life.play('eat')
  if (play === 'trick') life.trick()
  if (play === 'focus') requestAnimationFrame(() => field?.focus())
  if (play === 'party' && !calm() && b.up) setTimeout(() => { const r = body.querySelector('.bar')?.getBoundingClientRect(); if (r) { const c = document.createElement('canvas'); stage.insertBefore(c, orb); party(c, b.me, r.left + r.width / 2, r.bottom, r.width) } }, 180)
  if (play === 'point') point(x, y)
  if (play === 'hand') reach({ x, y })
  if (play === 'write') reach(null, true)
  if (play === 'swim') swim(x, y)
  if (ONLY_INK) return
  if (play === 'tink') tink()
})
/** A quiet sound before something that is hard to undo. */
function tink() {
  const a = new AudioContext(), o = a.createOscillator(), v = a.createGain(), t = a.currentTime
  o.type = 'sine'; o.frequency.setValueAtTime(1960, t); o.frequency.exponentialRampToValueAtTime(1480, t + 0.09); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.16, t + 0.008); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
  o.connect(v).connect(a.destination); o.start(); o.stop(t + 0.36); o.onended = () => void a.close()
}
/** For the tray: its head in your colour, and with its mask while it works. */
let trayed = ''
function portrait() {
  const key = `${b.me.theme} ${devicePixelRatio}`
  if (key === trayed || ONLY_INK) return
  trayed = key
  const size = Math.round(32 * Math.max(1, devicePixelRatio)), wearing = WEARS[b.me.theme] ?? WEARS.cream
  void parts(wearing, size, 1.28).then(d => {
    const shot = (p: Pose) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!; g.translate(-size * 0.17, -size * 0.02); paint(g, size * 1.34, p, d, 0); return c.toDataURL('image/png') }
    act('tray', { idle: shot(pose()), busy: shot(pose({ mask: 1 })) })
  })
}
arrange(); render(); portrait(); act('here', 'bar')
