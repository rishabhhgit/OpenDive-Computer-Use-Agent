// A small helper instead of a framework. A view says what should be there; this changes only what differs, so everything that glides or fades goes on undisturbed.

export interface Spec { tag: string; key: string; props: Props; kids: Kid[]; el?: Element }
export type Kid = Spec | string | null | undefined | false
/** `leave`: so many milliseconds it stays after it is gone, with the class "gone", to fade out. `made`: called once with the new element. */
export type Props = { key?: string; class?: string; style?: Record<string, string | number | null | undefined>; html?: string; leave?: number; made?: (e: any) => void } & Record<string, unknown>

export function h(tag: string, props: Props | null = null, ...kids: (Kid | Kid[])[]): Spec { const p = props ?? {}; return { tag, key: p.key ?? '', props: p, kids: kids.flat() } }
/** Something that was made elsewhere, such as the canvas of the logo. */
export const own = (e: Element, props: Props = {}): Spec => ({ tag: '', key: props.key ?? 'own', props, kids: [], el: e })

const now = new WeakMap<Node, Kid[]>(), had = new WeakMap<Element, Props>()
const SKIP = new Set(['key', 'style', 'html', 'leave', 'made'])
function dress(e: Element, props: Props) {
  const was = had.get(e) ?? {}, s = (e as HTMLElement).style
  for (const k of new Set([...Object.keys(was), ...Object.keys(props)])) {
    if (SKIP.has(k) || was[k] === props[k]) continue
    const v = props[k]
    if (k.startsWith('on')) (e as any)[k] = v ?? null
    else if (k === 'class') e.setAttribute('class', String(v ?? ''))
    else if (v == null || v === false) e.removeAttribute(k)
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  for (const k of new Set([...Object.keys(was.style ?? {}), ...Object.keys(props.style ?? {})])) {
    const v = props.style?.[k]
    if (was.style?.[k] !== v) s.setProperty(k, v == null ? null : String(v))
  }
  if (props.html !== was.html) e.innerHTML = props.html ?? ''
  had.set(e, props)
}
/** Makes what is inside `parent` look like `kids`. */
export function fill(parent: Element, kids: Kid[]) {
  const old = (now.get(parent) ?? []).filter(Boolean) as (Spec | { text: Text })[], left = new Set(old), next: (Spec | { text: Text })[] = []
  let at = 0
  for (const k of kids) {
    if (k == null || k === false) continue
    if (typeof k === 'string') {
      const t = [...left].find(o => 'text' in o) as { text: Text } | undefined
      if (t) { left.delete(t); if (t.text.data !== k) t.text.data = k; next.push(t) } else next.push({ text: document.createTextNode(k) })
      continue
    }
    const same = [...left].find(o => !('text' in o) && o.tag === k.tag && o.key === k.key && (!k.el || o.el === k.el)) as Spec | undefined
    if (same) { left.delete(same); k.el = same.el } else if (!k.el) { k.el = document.createElement(k.tag); dress(k.el, k.props); fill(k.el, k.kids); k.props.made?.(k.el); next.push(k); continue }
    dress(k.el!, k.props); if (k.tag && k.props.html === undefined) fill(k.el!, k.kids)
    next.push(k)
  }
  for (const o of left) {
    if ('text' in o) { o.text.remove(); continue }
    const e = o.el as HTMLElement, ms = o.props.leave
    if (!ms) { e.remove(); continue }
    // It keeps its place while it fades, and takes no more clicks.
    if (e.classList.contains('gone')) continue
    e.classList.add('gone'); e.inert = true
    setTimeout(() => e.remove(), ms)
  }
  const nodes = next.map(n => ('text' in n ? n.text : n.el!) as Node)
  for (const n of nodes) {
    let spot: ChildNode | null = parent.childNodes[at] ?? null
    while (spot && spot !== n && (spot as Element).classList?.contains('gone')) spot = parent.childNodes[++at] ?? null
    if (spot !== n) parent.insertBefore(n, spot)
    at++
  }
  now.set(parent, next as unknown as Kid[])
}
