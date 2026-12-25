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
 * With 1206 recordings of real people, with pauses and noise around them, it found 454 of 471 sentences in 17 other languages, and never took one of 735 in English, Hindi, both mixed and 13 more languages of India for one. */
export function foreign({ text, mark }: Reading, guess: Guess | null, first = 'hi'): boolean {
  const home = first === 'hi' ? HOME : [first], how = script(text), known = LEARNED.includes(mark) && !home.includes(mark)
  if (!how || home.includes(mark) || (first === 'hi' && how === 'devanagari')) return false
  if (!guess) return known || how === 'other'
  const sum = (l: string[]) => l.reduce((n, c) => n + (guess[c] ?? 0), 0), here = sum(home), there = sum([...LEARNED, ...NEAR].filter(c => !home.includes(c)))
  const all = words(text), sure = all.filter(w => ENGLISH.has(w)).length / all.length, may = all.filter(w => PERHAPS.has(w)).length / all.length
  if (home.includes('en') && !mark && how === 'latin' && (sure > 0.15 || sure + may >= (there < 0.9 ? 0.2 : 0.4))) return false
  // Vietnamese or Turkish can be told by their many accents, which English and Hindi in Latin letters do not have.
  const accents = how === 'latin' && letters(text, /[^\x00-\x7f]/g) > letters(text, /\p{L}/gu) * 0.12
  return there > 0.5 || (here < 0.6 && (known || how === 'other')) || (here < 0.8 && accents)
}

/** The language it most likely was. */
export const likeliest = (guess: Guess | null): [string, number] => Object.entries(guess ?? {}).sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
/** The languages of India that Nemotron does not know. */
export const INDIA = new Set('mr ne sa gu pa bn as ta te kn ml sd si'.split(' '))
/** Whether they are likely spoken at a computer, by its languages and its time zone. */
export const inIndia = (languages: string[], zone: string) => languages.some(l => /-(IN|NP|BD|LK|PK)$/i.test(l) || /^(hi|mr|ne|sa|gu|pa|bn|as|or|ta|te|kn|ml|sd|si|kok|mai)\b/i.test(l)) || /^Asia\/(Kolkata|Calcutta|Kathmandu|Katmandu|Dhaka|Colombo|Karachi)$/.test(zone)

/** The letters of the languages of India, where they stand in Unicode, and which languages are written in them. Hindi shares its own with Marathi and Nepali. */
const LETTERS: [number, number, string][] = [[0x980, 0x9ff, 'bn as'], [0xa00, 0xa7f, 'pa'], [0xa80, 0xaff, 'gu'], [0xb00, 0xb7f, 'or'], [0xb80, 0xbff, 'ta'], [0xc00, 0xc7f, 'te'], [0xc80, 0xcff, 'kn'], [0xd00, 0xd7f, 'ml']]
/** Little words of Marathi and Nepali that Hindi does not have, and the ones of Hindi. */
const MARATHI = /(^|\s)(आहे|आहेत|आणि|मला|मी|तुम्ही|तू|नाही|करा|उघडा|उघड|दाखवा|दाखव|लावा|पाठवा|पाठव|सांगा|शोधा|काय|कसे|कुठे|किती|पाहिजे|हवे|साठी|मध्ये|च्या|चे|ची|ला|ते|हे|झाले|होते|शकता|छ|छन्|गर्नुहोस्|गर|मलाई|को|लाई|गर्न|भएको|यो|त्यो)(?=\s|$)/gu, HINDI = /(^|\s)(है|हैं|हूँ|हूं|और|मुझे|मेरा|मेरे|मेरी|आप|नहीं|था|थी|थे|के|का|की|में|से|लिए|करो|करें|खोलो|दिखाओ|भेजो|बताओ|ने|यह|वह|कि|जो|तो|भी|पर)(?=\s|$)/gu
/** Whether the reading of the model for India is the right one, because somebody spoke Marathi, Malayalam, Tamil or another of its languages. `quick`: how Nemotron has read it. That one writes them down as if they were Hindi. */
export function indian(text: string, quick: Reading, guess: Guess | null): boolean {
  const all = letters(text, /[\p{L}\p{M}]/gu), own = LETTERS.find(([from, to]) => [...text].filter(c => c.codePointAt(0)! >= from && c.codePointAt(0)! <= to).length > all / 2), likely = (codes: string) => codes.split(' ').reduce((n, c) => n + (guess?.[c] ?? 0), 0)
  // Now and then it writes English in the letters of Punjabi or Malayalam. Mostly Nemotron says then that it was English.
  if (own) return quick.mark !== 'en' && (likely(own[2]) > 0.3 || !['bn as', 'pa'].includes(own[2]))
  if (letters(text, /[\u0900-\u097f]/g) <= all / 2) return false
  const there = (text.match(MARATHI) ?? []).length, here = (text.match(HINDI) ?? []).length
  return there > here || (there === here && likely('mr ne sa sd') > 0.5)
}
