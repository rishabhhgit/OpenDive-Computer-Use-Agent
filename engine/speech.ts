import { WIN } from './util.ts'
import { BESIDE_WORLD, NO_WORLD, STOP_WORLD, THANKS_WORLD, YES_WORLD } from './world.ts'

// These patterns are used here and in the app, so they must be valid in both JavaScript and Swift.
const MARKS = ',.!?।。！？、，،؟…¡¿', SEP = `[\\s${MARKS}]+`, END = `[\\s${MARKS}]*$`
/** The words of these lists, each only once. A word that is there twice can be read in two ways, and then a long text of it takes forever to test. */
function once(...lists: string[]) {
  const all = lists.flatMap(l => l.match(/([^|(]|\([^)]*\))+/gu) ?? []), odd = [...new Set(all.filter(w => /[()[\]?+*.]/.test(w)))], like = new RegExp(`^(${odd.join('|') || '(?!)'})$`, 'iu')
  return [...odd, ...new Set(all.filter(w => !odd.includes(w) && !like.test(w)).map(w => w.toLowerCase()))].join('|')
}
/** One of `words`, with any number of `words` and `fillers` around it, and nothing else. `lead` may only come before them: "nahi, ruko" is a stop, "rukna nahi" is the opposite. */
const only = (words: string, fillers: string, lead = fillers) => `^[\\s${MARKS}]*((${once(fillers, lead)})${SEP})*(${once(words)})(${SEP}(${once(words, fillers)}))*${END}`
/** The same in the other languages. They stay apart from Hindi and English, because a word that is in both lists would make a long text slow to test. */
const POLITE = `please|ok|okay|hey|oh|now|${BESIDE_WORLD}`
/** Said or typed on its own, one of these stops the agent. Speech recognition spells "ruko" in many ways: "Rugo", "Rocco", "Luko", "RukJao", "roop jaau",
 * and "bas karo" as "Bose karo", "Boss karo" or "buskaru". All of these were heard from a Hindi voice. */
const STOPS = 'stop|cancel|pause|halt|wait|hold on|r[uo]+([kg]h?[oua]*|c+k?[oua]+)(j[ao]+u?)?|r[uo]+p ?j[ao]+u?|l[uo]+[kc]+[ou]|rukna|ruki?ye|b[au]s+|bo(s+|se)|baz|(b[au]s|stop)k[a]?r[ou]+|bandh?|रुको|रुक|रुकिए|रुकिये|रुकना|रोको|रोक|रोकिए|रोकिये|स्टॉप|ठहरो|ठहरिए|बस|बंद|बन्द|कैंसल|कैंसिल'
const BESIDE = 'please|ok|okay|hey|oh|na|ji|kar|theek hai|thik hai|tk|everything|arr?e+y?|yaa?r|bhai|haan|no|abhi|zara|kara+|right|now|it|that|this|a (second|sec|minute|moment)|ek (second|minute|min)|karo|kar do|kardo|kro|karu|crow|car|do|j[ao]+u?|ja+i?ye|ki?jiye|dijiye|ho gaya|'
  + 'अरे|भाई|यार|प्लीज|प्लीज़|अभी|ज़रा|ज़रा|जरा|हाँ|हां|एक मिनट|एक सेकंड|जाओ|जा|जाइए|जाइये|दो|करो|कर दो|कीजिए|कीजिये|दीजिए|दीजिये|हो गया|ना|जी|कर|ठीक है'
const NOT = 'nahi+n?|नहीं|नही'
export const STOP = `${only(STOPS, BESIDE, NOT)}|${only(STOP_WORLD, POLITE, NO_WORLD)}`
/** "Stop, that's the wrong window": what is happening right now has to end, and then the rest counts. */
const HALT = `^[\\s${MARKS}]*((${once(BESIDE, NOT)})${SEP})*(${STOPS})([\\s${MARKS}]|$)|^[\\s${MARKS}]*((${once(POLITE, NO_WORLD)})${SEP})*(${once(STOP_WORLD)})([${MARKS}]|$)`
/** Said during the few seconds before a step, these cancel it or let it go ahead. */
export const NO = `^[¡¿]?(no+|nope|don.?t|nahi+n?|nai|naa?|mat|नहीं|मत|ना|${NO_WORLD})([\\s${MARKS}].*)?$`
const AGREE = 'yes|yeah|yep|yup|ok|okay|sure|go ahead|do it|send it|send|haa?n?|ji|theek hai|thik hai|kar do|kardo|kar dijiye|bhej do|bhejo|bhej dijiye|हाँ|हां|जी|ठीक है|कर दो|कर दीजिए|कर दीजिये|भेज दो|भेजो|भेज दीजिए|भेज दीजिये'
export const YES = `${only(AGREE, 'please|now|right|bhai|abhi|प्लीज|प्लीज़|अभी|भाई')}|${only(YES_WORLD, POLITE)}`
/** Agreement or applause. It changes nothing about what the agent is doing, so its steps go on. */
const PRAISE = 'good|great|nice|perfect|cool|wow|correct|exactly|thanks?|thank you|well done|good job|ac+h+a+|sahi|sahi hai|badhiya|shabash|shukriya|dhanyavaa?d|अच्छा|सही|सही है|बढ़िया|शाबाश|शुक्रिया|धन्यवाद'
const AROUND = 'please|now|right|bhai|bro|yaa?r|abhi|very|so|that.?s|it.?s|is|oh|hey|job|work|bahut|ekdum|प्लीज|अभी|भाई|यार|बहुत|एकदम'
const CHEER = `${only(`${AGREE}|${PRAISE}|go on|continue|keep going|carry on|chalo|karte raho|चलो|करते रहो`, AROUND)}|${only(`${YES_WORLD}|${THANKS_WORLD}`, POLITE)}`
/** The same without everything that can also mean "do it". Once the work is done, this needs no answer. */
const THANKS = `${only(`yes|yeah|yep|yup|ok|okay|sure|haa?n?|ji|theek hai|thik hai|हाँ|हां|जी|ठीक है|${PRAISE}`, AROUND)}|${only(`${YES_WORLD}|${THANKS_WORLD}`, POLITE)}`
/** Sounds that are not words, which the recognizer writes down anyway. */
export const NOISE = only('u+h+|u+m+|h+m+|a+h+|o+h+|e+r+|e+h+|m+h*m+|huh|aa+|oo+|उह|हम्म|आह|ओह', 'u+h+|u+m+')
/** A sentence that stops here is not finished, so there is a longer wait for the rest. The recognizer ends everything with a full stop, so that says nothing. */
export const OPEN = "(^|[\\s,])(a|an|the|my|your|his|her|their|our|and|or|but|to|of|for|at|with|from|by|about|into|is|are|was|am|i|we|then|than|as|if|when|because|called|named|saying|says|write|type|search|open|uh+|um+|hm+|matlab|aur|ya|lekin|ki|ka|ke|ko|se|mein|(?<!(for|to|with|show|give|tell|let|help|call|send|read) )me|par|pe|ek|mera|meri|mere|uska|uski|iska|iski|jo|jab|agar|toh|phir|fir|naam|और|या|लेकिन|कि|की|का|के|को|से|में|पर|एक|मेरा|मेरी|मेरे|जो|जब|अगर|तो|फिर|नाम|मतलब)[\\s,.।…]*$"
/** Words the recognizer should expect. What is on the screen is added to them. */
export const EXPECTED = ['ruko', 'ruk jao', 'bas karo', 'band karo', 'stop', 'रुको', 'रुक जाओ', 'बस', ...(WIN ? ['Edge', 'File Explorer', 'Notepad'] : ['Safari', 'Finder', 'Notes']), 'Chrome', 'Brave', 'WhatsApp', 'YouTube', 'Gmail', 'guess', 'click', 'scroll', 'type']

const test = (p: string) => { const re = new RegExp(p, 'iu'); return (t: string) => re.test(t.trim()) }
export const isStop = test(STOP), isHalt = test(HALT), isYes = test(YES), isCheer = test(CHEER), isThanks = test(THANKS), isNoise = test(NOISE), isOpen = test(OPEN)
const no = test(NO)
/** Only a no, and not also a new instruction. */
export const isNo = (t: string) => no(t) && t.trim().split(/\s+/).length < 3
/** Stop words that can also be about music or a video. */
export const isMedia = (t: string) => isStop(t) && /\b(pause|bandh?)\b|बंद|बन्द/i.test(t)
