import { type Ear, understand } from './open.ts'
import { type Guess, indian, likeliest, type Reading } from './which.ts'

/** Reads a stretch a second time. `quick`: how the first listener has read it, as soon as it has, or null if this stretch turned out to be only a part of one.
 * The answer: the text that counts, and another reading of the same words if there is a useful one. */
export type Again = (sound: Float32Array, names: string[], quick: Promise<Reading | null>) => Promise<{ text: string; other: string } | null>
/** Everything a PC may have besides the first listener. `which` names the language, `india` knows the languages of India, and `careful` seldom mishears a name in Hindi, English and 28 more, but only quick PCs have it. */
export interface Others { which: ((sound: Float32Array) => Promise<Guess>) | null; india: Ear | null; careful: Ear | null }

const some = (t: string) => /[\p{L}\p{N}]/u.test(t), words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
/** At least half of the words are the same. Otherwise one of them has understood nothing, and would only confuse the AI. */
const alike = (a: string, b: string) => { const all = new Set(words(a)), l = words(b); return l.filter(w => all.has(w)).length >= l.length / 2 }

/** What the careful one has learned besides English and Hindi. */
const CAREFUL = new Set('zh ar de fr es pt id it ko ru th vi ja tr ms jw nl af sv da fi pl cs tl fa el hu mk ro'.split(' '))

/** Puts together what all of them make of it. `o` is asked each time, because they are loaded one after the other. */
export const again = (first: Ear, o: Others): Again => async (sound, names, quick) => {
  const { which, india, careful } = o, guess = which?.(sound).catch(() => null) ?? Promise.resolve(null), s = await india?.read(sound).catch(() => '') ?? ''
  // It begins while the first one is still finishing, so that you wait less. Marathi or Tamil needs no other opinion.
  const own = some(s) && indian(s, { text: '', mark: '' }, await guess), c = careful && !own ? careful.read(sound, names).catch(() => '') : null
  const q = await quick
  if (!q) return null
  const g = await guess, n = await understand(first, sound, async () => g, 'hi', q), better = await c ?? ''
  if (!n.foreign && some(s) && indian(s, q, g)) return { text: s, other: n.text }
  if (some(better) && (!n.foreign || CAREFUL.has(q.mark || likeliest(g)[0]))) return { text: better, other: n.text }
  if (!some(n.text)) return { text: s, other: '' }
  return { text: n.text, other: !n.foreign && some(s) && (/[\u0900-\u097f]/.test(s) || alike(n.text, s)) ? s : '' }
}
