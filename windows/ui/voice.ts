import { act } from './bridge.ts'
import { language, plain } from './words.ts'

// Reads answers aloud with the voices of Windows, in the language of the answer.

let run = 0
function voices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise(ok => { const done = () => ok(speechSynthesis.getVoices()); speechSynthesis.addEventListener('voiceschanged', done, { once: true }); setTimeout(done, 1500) })
}
/** The best voice of this PC for a language. The newer ones of Windows are called "Natural" or "Online". */
async function best(lang: string) {
  const all = await voices(), base = lang.slice(0, 2), mine = navigator.language
  const rate = (v: SpeechSynthesisVoice) => { const l = v.lang.replace('_', '-'); return l.slice(0, 2) !== base ? -1 : (l === lang || (lang === 'en' && l === mine) ? 4 : 0) + (/natural|online|neural/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0) }
  return all.filter(v => rate(v) >= 0).sort((a, b) => rate(b) - rate(a))[0] ?? null
}
/** Says it, and stops what was being said before. Nothing: it only stops. */
export async function speak(text: string) {
  const mine = ++run
  speechSynthesis.cancel(); act('speaking', false)
  const say = plain(text)
  if (!say) return
  const lang = language(say), voice = await best(lang)
  // Without a voice for this language it would only be noise.
  if (mine !== run || !voice) return
  // Long texts stop in the middle in some versions of Windows, so they are said sentence by sentence.
  const parts = say.match(/[^.!?।]+[.!?।]*\s*/g) ?? [say]
  act('speaking', true)
  for (const p of parts.slice(0, 40)) {
    if (mine !== run) return
    await new Promise<void>(ok => { const u = new SpeechSynthesisUtterance(p.trim()); u.voice = voice; u.lang = voice.lang; u.rate = 1.05; u.onend = u.onerror = () => ok(); speechSynthesis.speak(u) })
  }
  if (mine === run) act('speaking', false)
}
