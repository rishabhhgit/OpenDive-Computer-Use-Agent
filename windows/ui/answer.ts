import { h, type Kid } from './dom.ts'
import { icon, sign } from './look.ts'

// The answer: Markdown, laid out so that nothing ever leaves its card. Long words and links wrap, lists keep their indent, code gets
// a field of its own. It takes the room it needs, as far as the screen has it, and only then it scrolls. As in native/Answer.swift.

export type Block = { is: 'text' | 'head' | 'quote' | 'code'; text: string } | { is: 'item'; level: number; mark: string; text: string } | { is: 'rule' } | { is: 'table'; rows: string[][] }

/** Reads Markdown line by line. Unfinished code, while the answer is still being written, is code already. */
export function read(source: string): Block[] {
  const out: Block[] = []
  let text: string[] = [], table: string[][] = [], code: string[] | null = null, gap = true
  const close = () => { if (text.length) out.push({ is: 'text', text: text.join('\n') }); if (table.length) out.push({ is: 'table', rows: table }); text = []; table = [] }
  for (const raw of source.replaceAll('\r\n', '\n').split('\n')) {
    const line = raw.trim()
    if (/^(```|~~~)/.test(line)) { if (code) { out.push({ is: 'code', text: code.join('\n') }); code = null } else { close(); code = [] } continue }
    if (code) { code.push(raw); continue }
    if (!line) { close(); gap = true; continue }
    const after = gap
    gap = false
    if (line[0] === '|' && line.split('|').length > 2) {
      if (text.length) close()
      const cells = line.replace(/^\|+|\|+$/g, '').split('|').map(c => c.trim())
      if (!cells.every(c => /^[-: ]+$/.test(c))) table.push(cells)
      continue
    }
    if (table.length) close()
    const head = /^#{1,6} (.*)$/.exec(line)
    if (head) { close(); out.push({ is: 'head', text: head[1] }); continue }
    if (/^([-*_])( ?\1){2,}$/.test(line)) { close(); out.push({ is: 'rule' }); continue }
    if (line[0] === '>') { close(); out.push({ is: 'quote', text: line.slice(1).trim() }); continue }
    const item = /^([-*+•]|\d{1,3}[.)])\s+(.*)$/.exec(line)
    if (item) {
      close()
      const indent = [.../^[ \t]*/.exec(raw)![0]].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0), box = /^\[( |x)\] /i.exec(item[2])
      out.push({ is: 'item', level: Math.min(3, Math.floor(indent / 2)), mark: box ? (box[1] === ' ' ? '☐' : '☑') : /\d/.test(item[1]) ? item[1] : '•', text: box ? item[2].slice(4) : item[2] })
      continue
    }
    // A line that goes on below a point of a list belongs to that point.
    const last = out.at(-1)
    if (!after && !text.length && raw[0] === ' ' && last?.is === 'item') { last.text += `\n${line}`; continue }
    text.push(line)
  }
  close()
  if (code?.length) out.push({ is: 'code', text: code.join('\n') })
  return out
}
/** Bold, links and the like within one line. Anything that is not proper Markdown stays as it was written. A link may come from a page the agent has read, so it opens nothing but web pages and mail. */
export function inline(s: string): Kid[] {
  const out: Kid[] = [], find = /`([^`\n]+)`|\*\*([^\n]+?)\*\*|__([^\n]+?)__|~~([^\n]+?)~~|\[([^\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)|(?<![\w*])\*([^*\n]+)\*(?![\w*])|(?<!\w)_([^_\n]+)_(?!\w)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g
  let at = 0
  for (const m of s.matchAll(find)) {
    if (m.index < at) continue
    if (m.index > at) out.push(s.slice(at, m.index))
    at = m.index + m[0].length
    const link = (url: string, kids: Kid[]) => (/^(https?|mailto):/i.test(url) && URL.canParse(url) ? h('a', { href: url, title: url }, ...kids) : h('span', null, ...kids))
    if (m[1]) out.push(h('code', null, m[1]))
    else if (m[2] ?? m[3]) out.push(h('strong', null, ...inline(m[2] ?? m[3])))
    else if (m[4]) out.push(h('s', null, ...inline(m[4])))
    else if (m[5]) out.push(link(m[6], inline(m[5])))
    else if (m[7] ?? m[8]) out.push(h('em', null, ...inline(m[7] ?? m[8])))
    else out.push(link(m[9], [m[9]]))
  }
  if (at < s.length) out.push(s.slice(at))
  return out
}
function one(b: Block): Kid {
  switch (b.is) {
    case 'text': return h('p', { class: 'text' }, ...inline(b.text))
    case 'head': return h('h4', null, ...inline(b.text))
    case 'quote': return h('blockquote', null, ...inline(b.text))
    case 'code': return h('pre', null, b.text || ' ')
    case 'rule': return h('hr')
    case 'item': return h('div', { class: 'item', style: { 'padding-left': `${b.level * 18}px` } }, h('i', null, b.mark), h('span', null, ...inline(b.text)))
    case 'table': return Math.max(...b.rows.map(r => r.length)) <= 4
      ? h('table', null, h('tbody', null, ...b.rows.map(r => h('tr', null, ...r.map(c => h('td', null, ...inline(c)))))))
      : h('div', null, ...b.rows.map((r, i) => h('p', null, i ? h('span', null, ...inline(r.join('  ·  '))) : h('strong', null, ...inline(r.join('  ·  '))))))
  }
}
export const blocks = (text: string, size = 15): Kid => h('div', { class: 'blocks', style: { 'font-size': `${size}px` } }, ...read(text).map(one))

/** Shows by a soft edge and a small button that there is more below. */
function edges(e: HTMLElement) {
  const more = e.scrollHeight - e.scrollTop - e.clientHeight > 6
  e.style.setProperty('--t', e.scrollTop > 6 ? '26px' : '0px'); e.style.setProperty('--b', more ? '46px' : '0px')
  const b = e.parentElement?.querySelector<HTMLElement>('.more')
  if (b) { b.style.opacity = more ? '1' : '0'; b.inert = !more }
}
/** `high`: how high it may get before it scrolls. */
export const answer = (text: string, high: number): Kid => h('div', { key: 'answer', style: { position: 'relative', 'margin-top': '2px' } },
  h('div', { class: 'scroll fades', style: { 'max-height': `${Math.max(160, Math.min(520, high))}px` }, onscroll: (e: Event) => edges(e.target as HTMLElement), made: (e: HTMLElement) => { new ResizeObserver(() => edges(e)).observe(e); new MutationObserver(() => edges(e)).observe(e, { childList: true, subtree: true, characterData: true }) } },
    h('div', { style: { padding: '8px 18px 18px' } }, blocks(text))),
  h('button', { class: 'press soft more', title: 'More', 'aria-label': 'More', style: { opacity: '0' }, onclick: (e: MouseEvent) => { const s = (e.currentTarget as HTMLElement).previousElementSibling as HTMLElement; s.scrollBy({ top: s.clientHeight * 0.8, behavior: 'smooth' }) } }, sign('down', 12, 3)))

let copied = 0
/** Puts the answer on the clipboard, and says so. */
export const copier = (text: string, copy: (t: string) => void, again: () => void): Kid => {
  const done = performance.now() < copied
  return icon(done ? 'check' : 'copy', done ? 'Copied' : 'Copy the answer', () => { copy(text); copied = performance.now() + 1400; again(); setTimeout(again, 1450) }, 24, { key: 'copy' })
}
