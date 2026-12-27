// Which words of the AI are shown. Whoever asks for something to be done sees that it is done, and wants no text about it. The AI is told so in rules.ts, but it does not always keep to it. So this decides, and not the AI.

/** The word it puts in front of what the user has to read. */
const KIND = /^[\s*_"“]*(answer|question|problem)[\s*_]*[:：][\s*_]*/i
/** "-", however it is written. */
const SILENT = /^[\s\-–—.]*$/
/** Nothing but one question: it cannot go on without you. After "Done!" a question is only an offer. */
const ALONE = /^[^.!?。！？।\n]+[?？؟][\s*_"”]*$/

const WANTS = /[?？؟]|^\s*(what|whats|when|where|who|whose|why|which|how|is|are|was|were|does|did|has|have)\b|\b(tell me|explain|kya|kab|kaha+n?|kaun|kyu+n?|kyon|kais[aei]|kitn[aei]|bata\w*)\b|क्या|कब|कहाँ|कहां|कौन|क्यों|कैस|कितन|बता|काय|कुठे|किती|सांग/iu
/** "Can you open YouTube?" asks for something to be done. "Can you tell me the time?" does not. */
const POLITE = /^\s*((please|hey|ok|okay)[\s,]+)*(can|could|would|will) (you|u)\b|\bsak(te|ta|ti) (ho|hai|hain)\b|सकत[ेाी] (हो|है|हैं)/iu, TELL = /\b(tell|explain|say|describe|read|bata\w*)\b|बता/iu
/** Whether the user wants to know something. It only counts when the AI has not said itself what kind of text it is. */
export const wantsToKnow = (text: string) => WANTS.test(text) && (!POLITE.test(text) || TELL.test(text))

/** What is shown of a text. `did`: it has used the mouse or keyboard for this task. `asked`: the user wants to know something. `done`: this is all of it. `free`: the user has given complete access and does not want to be asked anything. */
export function shown(text: string, o: { did: boolean; asked: boolean; done: boolean; free?: boolean }): string {
  const kind = KIND.exec(text), rest = kind ? text.slice(kind[0].length) : text
  if (SILENT.test(rest)) return ''
  if (o.free && (kind ? /^question$/i.test(kind[1]) : !o.asked && ALONE.test(rest))) return ''
  return kind || o.asked || (o.done && (!o.did || ALONE.test(rest))) ? rest : ''
}
