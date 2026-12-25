import { h, type Kid, type Props } from './dom.ts'

// The colours, the buttons and the signs. Everything about sizes and glass is in style.css. The same look as native/Look.swift on the Mac.

export interface Theme { id: string; title: string; light: string[]; deep: string; bold: string[]; pale: string }
export const THEMES: Theme[] = [
  { id: 'cream', title: 'Cream', light: ['#FFD9B8', '#E3A678', '#FFF1DF'], deep: '#23150D', bold: ['#98502C', '#CF8656', '#E9B58C'], pale: '#FFFAF4' },
  { id: 'snow', title: 'Snow', light: ['#F6F1EC', '#CFC3B9', '#FFFFFF'], deep: '#151210', bold: ['#75604F', '#A69183', '#CDBDB1'], pale: '#FCFBFA' },
  { id: 'lagoon', title: 'Lagoon', light: ['#6FF2D0', '#2FC4D6', '#D2FFE9'], deep: '#03201F', bold: ['#0A7B82', '#12A5C4', '#22C293'], pale: '#F1FBFA' },
  { id: 'violet', title: 'Violet', light: ['#BEA6FF', '#7F78FF', '#FFA9F1'], deep: '#140B2E', bold: ['#6A45E4', '#4F6BF2', '#D84FCB'], pale: '#F8F6FF' },
  { id: 'rose', title: 'Rose', light: ['#FFA3C7', '#E873E8', '#FFD9E6'], deep: '#280A1E', bold: ['#C3277E', '#B24BE0', '#FF7DAE'], pale: '#FFF5FA' },
  { id: 'coral', title: 'Coral', light: ['#FFA585', '#FF6B8B', '#FFE0A8'], deep: '#290D10', bold: ['#CB3A2C', '#F0486F', '#F7A23B'], pale: '#FFF6F3' },
  { id: 'graphite', title: 'Graphite', light: ['#DCE3EC', '#9BA8B8', '#FFFFFF'], deep: '#0B0C10', bold: ['#3C4759', '#66758B', '#A3B0C2'], pale: '#F6F7F9' },
]
export const theme = (id: string) => THEMES.find(t => t.id === id) ?? THEMES[0]
/** White glass with dark text, or dark glass with white text, in the colour you chose. */
export function wear(id: string, dark: boolean) {
  const t = theme(id), e = document.documentElement, s = e.style
  e.classList.toggle('dark', dark)
  s.setProperty('--base', dark ? t.deep : t.pale); s.setProperty('--accent', dark ? t.light[0] : t.bold[0]); s.setProperty('--depth', dark ? t.deep : t.light[1])
  t.light.forEach((c, i) => s.setProperty(`--light${i}`, c)); t.bold.forEach((c, i) => s.setProperty(`--bold${i}`, c))
}

/** Signs on a field of 24 by 24, drawn with one line. `!` in front: filled. */
const SIGNS: Record<string, string> = {
  mic: '!M12 14.6a3.6 3.6 0 0 0 3.6-3.6V6.1a3.6 3.6 0 1 0-7.2 0V11a3.6 3.6 0 0 0 3.6 3.6Z|M5.6 11a6.4 6.4 0 0 0 12.8 0M12 17.4v3.8',
  mute: '!M12 14.6a3.6 3.6 0 0 0 3.6-3.6V6.1a3.6 3.6 0 1 0-7.2 0V11a3.6 3.6 0 0 0 3.6 3.6Z|M5.6 11a6.4 6.4 0 0 0 12.8 0M12 17.4v3.8M4 3.4l16 17.2',
  stop: '!M7.4 5h9.2A2.4 2.4 0 0 1 19 7.4v9.2a2.4 2.4 0 0 1-2.4 2.4H7.4A2.4 2.4 0 0 1 5 16.6V7.4A2.4 2.4 0 0 1 7.4 5Z',
  up: 'M12 20V4.6M5.2 11.2 12 4.4l6.8 6.8', right: 'M4 12h15.4M12.8 5.2l6.8 6.8-6.8 6.8', down: 'M5 8.8l7 7 7-7', next: 'M9 5l7 7-7 7', back: 'M15 5l-7 7 7 7',
  again: 'M19.6 12a7.6 7.6 0 1 1-2.3-5.5M19.8 3.4v4.4h-4.4', close: 'M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4', check: 'M4.6 12.8l5 5L19.6 6.6',
  copy: 'M8.6 8.6V6.2a2.2 2.2 0 0 1 2.2-2.2h7a2.2 2.2 0 0 1 2.2 2.2v7a2.2 2.2 0 0 1-2.2 2.2h-2.4M6.2 8.6h7a2.2 2.2 0 0 1 2.2 2.2v7a2.2 2.2 0 0 1-2.2 2.2h-7A2.2 2.2 0 0 1 4 17.8v-7a2.2 2.2 0 0 1 2.2-2.2Z',
  minus: 'M5 12h14', stars: '!M9.6 5.2c.7 4.3 2.7 6.5 7 7.7-4.3 1.2-6.3 3.4-7 7.7-.7-4.3-2.7-6.5-7-7.7 4.3-1.2 6.3-3.4 7-7.7ZM18.2 2.6c.3 2.2 1.3 3.3 3.5 3.9-2.2.6-3.2 1.7-3.5 3.9-.3-2.2-1.3-3.3-3.5-3.9 2.2-.6 3.2-1.7 3.5-3.9Z',
  shield: '!M12 2.2 20 5v6.2c0 4.9-3.2 8.6-8 10.6-4.8-2-8-5.7-8-10.6V5l8-2.8ZM10.9 15.7l5.7-6.3-1.6-1.4-4.2 4.7-2-1.9-1.4 1.5 3.5 3.4Z', guard: 'M12 3l7.2 2.5v5.7c0 4.4-2.9 7.7-7.2 9.6-4.3-1.9-7.2-5.2-7.2-9.6V5.5L12 3Z|!M12 3v17.8c-4.3-1.9-7.2-5.2-7.2-9.6V5.5L12 3Z',
  wave: 'M4 10v4M8 6.5v11M12 3.5v17M16 7.5v9M20 10v4', keys: 'M4.6 6.5h14.8A1.6 1.6 0 0 1 21 8.1v7.8a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 15.9V8.1a1.6 1.6 0 0 1 1.6-1.6ZM6.8 10h.1M10.2 10h.1M13.7 10h.1M17.1 10h.1M8 14h8', speaker: '!M4 9.4v5.2h3.4l4.6 4V5.4l-4.6 4H4Z|M15.6 9a4.4 4.4 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2', quiet: '!M4 9.4v5.2h3.4l4.6 4V5.4l-4.6 4H4Z|M16 9.4l5 5.2M21 9.4l-5 5.2',
  gear: '!M10.3 2.6h3.4l.5 2.6c.6.2 1.2.5 1.7.9l2.5-.9 1.7 3-2 1.7a7 7 0 0 1 0 2l2 1.8-1.7 2.9-2.5-.8c-.5.4-1.1.7-1.7.9l-.5 2.7h-3.4l-.5-2.7a6 6 0 0 1-1.7-.9l-2.5.8-1.7-2.9 2-1.8a7 7 0 0 1 0-2l-2-1.7 1.7-3 2.5.9c.5-.4 1.1-.7 1.7-.9l.5-2.6ZM12 8.2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  home: 'M4 11.2 12 4.4l8 6.8M6 9.6v8.8a1.4 1.4 0 0 0 1.4 1.4h9.2a1.4 1.4 0 0 0 1.4-1.4V9.6', person: 'M12 11.4a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4ZM4.8 20c.5-3.6 3.3-5.8 7.2-5.8s6.7 2.2 7.2 5.8',
  paw: '!M12 11.6c2.7 0 5 2.6 5 4.9 0 1.7-1.2 2.7-2.7 2.7-1 0-1.5-.4-2.3-.4s-1.3.4-2.3.4c-1.5 0-2.7-1-2.7-2.7 0-2.3 2.3-4.9 5-4.9ZM8.9 9.8c-1.1 0-2-1.2-2-2.7s.9-2.6 2-2.6 2 1.2 2 2.6-.9 2.7-2 2.7ZM15.1 9.8c-1.1 0-2-1.2-2-2.7s.9-2.6 2-2.6 2 1.2 2 2.6-.9 2.7-2 2.7ZM5.2 14c-1 0-1.9-1-1.9-2.2s.8-2.1 1.8-2.1S7 10.7 7 11.9 6.2 14 5.2 14ZM18.8 14c-1 0-1.8-1-1.8-2.2s.9-2.1 1.9-2.1 1.8.9 1.8 2.1S19.8 14 18.8 14Z',
  lock: '!M7 10.4h10a1.8 1.8 0 0 1 1.8 1.8v6a1.8 1.8 0 0 1-1.8 1.8H7a1.8 1.8 0 0 1-1.8-1.8v-6A1.8 1.8 0 0 1 7 10.4Z|M8 10V7.6a4 4 0 0 1 8 0V10', load: 'M12 4v11M7 10.6l5 5 5-5M5 20h14',
  trash: 'M5 7h14M10 4h4M7 7l.8 12a1.4 1.4 0 0 0 1.4 1.3h5.6a1.4 1.4 0 0 0 1.4-1.3L17 7', open: 'M9 5H6.4A1.4 1.4 0 0 0 5 6.4v11.2A1.4 1.4 0 0 0 6.4 19h11.2a1.4 1.4 0 0 0 1.4-1.4V15M13 5h6v6M19 5l-8.4 8.4',
}
const drawn = new Map<string, string>()
export function sign(name: string, size: number, heavy = 2.1, props: Props = {}): Kid {
  const key = `${name} ${heavy}`
  if (name === '!') return h('span', { ...props, class: `sign ${props.class ?? ''}`, style: { width: `${size}px`, height: `${size}px`, ...props.style }, html: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z"/><path stroke="var(--under,#fff)" stroke-width="2.4" stroke-linecap="round" d="M12 6.8v6.2M12 16.9v.1"/></svg>' })
  if (!drawn.has(key)) drawn.set(key, `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">${SIGNS[name].split('|').map(p => (p[0] === '!' ? `<path fill="currentColor" fill-rule="evenodd" d="${p.slice(1)}"/>` : `<path stroke="currentColor" stroke-width="${heavy}" d="${p}"/>`)).join('')}</svg>`)
  return h('span', { ...props, class: `sign ${props.class ?? ''}`, style: { width: `${size}px`, height: `${size}px`, ...props.style }, html: drawn.get(key) })
}

type Act = (e: MouseEvent) => void
const button = (cls: string, name: string, act: Act, kids: Kid[], more: Props = {}) => h('button', { type: 'button', title: name, 'aria-label': name, onclick: act, ...more, class: `press ${cls} ${more.class ?? ''}` }, ...kids)
const round = (side: number): Record<string, string> => ({ width: `${side}px`, height: `${side}px`, 'border-radius': `${side / 2}px` })
/** A sign that is a button, quiet until the pointer is over it. */
export const icon = (what: string, name: string, act: Act, side = 28, more: Props = {}) => button('bare', name, act, [sign(what, side * 0.56)], { ...more, style: { ...round(side), ...more.style } })
/** The same cross everywhere. Whatever is open can be closed with it, and it is always there to see. */
export const cross = (name: string, act: Act, side = 24, more: Props = {}) => button('soft', name, act, [sign('close', side * 0.5, 3)], { key: 'close', ...more, style: round(side) })
/** The one black button. The sign on it changes with what it does. */
export const main = (what: string, name: string, act: Act, side = 26, more: Props = {}) => button('strong', name, act, [sign(what, side * 0.56, 2.8, { key: what, class: 'swap' })], { key: 'main', ...more, style: round(side) })
/** A short word on a button. */
export const pill = (title: string, act: Act, kind: 'soft' | 'strong' | 'bare' = 'soft', small = false, more: Props = {}) => button(`${kind} pill${small ? ' small' : ''}`, title, act, [title], more)
/** A button that takes all the room there is. */
export const wide = (title: string, act: Act, kind: 'soft' | 'strong' = 'soft', more: Props = {}) => button(`${kind} wide`, title, act, [title], more)
/** A sign on a small tile, in the colour you chose. */
export const emblem = (what: string, side = 32): Kid => h('span', { key: 'emblem', class: 'emblem', style: { width: `${side}px`, height: `${side}px`, 'border-radius': `${side * 0.34}px` } }, sign(what, side * 0.52, 2.3))
const LOGOS: Record<string, string> = { claude: 'claude', codex: 'chatgpt', gemini: 'gemini' }
/** The logo of a company whose AI you can use, in its own colours. The tile is white on dark glass too, because the logo of ChatGPT is black. */
export const brand = (id: string, side = 42): Kid => LOGOS[id] ? h('span', { key: 'brand', class: 'emblem brand', style: { width: `${side}px`, height: `${side}px`, 'border-radius': `${side * 0.34}px` } }, h('img', { src: `art/${LOGOS[id]}.svg`, alt: '', width: side * 0.6, height: side * 0.6, draggable: 'false' })) : emblem('stars', side)
/** A word that tells how something is. */
export const badge = (title: string, color: string): Kid => h('span', { key: 'badge', class: 'badge', style: { color } }, title)
/** An open ring that turns while something is going on. */
export const ring = (size: number, props: Props = {}): Kid => h('span', { ...props, class: `ring ${props.class ?? ''}`, style: { width: `${size}px`, height: `${size}px` } })
