// Which language somebody speaks, so that nobody has to choose one. It decides whose text counts when two listeners have read the same sound.

/** What a listener has understood. `mark`: the language it says it heard, as "de". It says so in about half of all short sentences. */
export interface Reading { text: string; mark: string }
/** How likely each language is, by its code, as a small model hears it. That one knows 107 languages but takes the English of India for all sorts of things, so it never decides alone. */
export type Guess = Record<string, number>

/** English and the languages of India. On a Mac one recognizer of Apple's understands them all. */
const HOME = 'en hi ur mr ne sa gu pa bn as ta te kn ml sd si'.split(' ')
/** The other languages that Nemotron has learned, and their neighbours, which the small model takes for them. */
const LEARNED = 'es pt fr it de nl tr ru ar ja ko vi uk pl sv cs nb no da bg fi hr sk zh hu ro et el he iw'.split(' '), NEAR = 'ca gl oc lb af nn fo is bs sr sl be mk az lv lt mt br eu'.split(' ')
/** Words that show that a text is English. The others are words in more languages than that. */
const ENGLISH = new Set('the my you what where when how open play show please can with this that and from not be set turn'.split(' ')), PERHAPS = new Set('a an is are was to of in on me i it for at do have has'.split(' '))
const words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
const letters = (t: string, of: RegExp) => (t.normalize('NFC').match(of) ?? []).length
/** The letters of most of the text. */
function script(t: string) {
  const all = letters(t, /\p{L}/gu)
  return !all ? '' : letters(t, /\p{Script=Latin}/gu) > all / 2 ? 'latin' : letters(t, /[\u0900-\u097f]/g) > all / 2 ? 'devanagari' : 'other'
}
/** Hindi or English was spoken, and Nemotron understood nothing or took the beginning for another language, which its letters or its mark show. In our recordings it was English every time, and never Hindi. */
export const astray = ({ text, mark }: Reading) => !/[\p{L}\p{N}]/u.test(text) || /\p{L}/u.test(text.normalize('NFC').replace(/[A-Za-zéèêçñï\u0900-\u097f]/g, '')) || LEARNED.includes(mark)
/** Whether Nemotron's reading is the right one, because somebody spoke a language that the first listener does not know: for "hi" everything except English and the languages of India, otherwise everything but its own.
 * With 977 recordings of real people it was right for 321 of 327 sentences in 17 other languages, and never wrong for 650 in English, Hindi, both mixed and 13 more languages of India. */
export function foreign({ text, mark }: Reading, guess: Guess | null, first = 'hi'): boolean {
  const home = first === 'hi' ? HOME : [first], how = script(text), known = LEARNED.includes(mark) && !home.includes(mark)
  if (!how || home.includes(mark) || (first === 'hi' && how === 'devanagari')) return false
  if (!guess) return known || how === 'other'
  const sum = (l: string[]) => l.reduce((n, c) => n + (guess[c] ?? 0), 0), here = sum(home), there = sum([...LEARNED, ...NEAR].filter(c => !home.includes(c)))
  const all = words(text), sure = all.filter(w => ENGLISH.has(w)).length / all.length, may = all.filter(w => PERHAPS.has(w)).length / all.length
  if (home.includes('en') && !mark && how === 'latin' && (sure > 0.15 || (sure + may >= 0.2 && there < 0.9))) return false
  // Vietnamese or Turkish can be told by their many accents, which English and Hindi in Latin letters do not have.
  const accents = how === 'latin' && letters(text, /[^\x00-\x7f]/g) > letters(text, /\p{L}/gu) * 0.12
  return there > 0.5 || (here < 0.6 && (known || how === 'other')) || (here < 0.8 && accents)
}
