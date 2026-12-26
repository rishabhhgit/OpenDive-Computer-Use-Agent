import * as panel from './panel.ts'
import { BROWSERS, type Target } from './limits.ts'
import { WIN } from './util.ts'
import { NO_WORLD } from './world.ts'

// Simple commands that are done at once: "open YouTube", "scroll down", "volume up". Asking an AI for these takes seconds, and it would do just the same.
// Only a whole sentence counts, and a name only if there is an app or a page that is called exactly like that. Everything else goes to the AI.

/** What was asked for. `where`: only if such an app is in front, because elsewhere the same words mean something else. */
export type Wish = { open: string; within?: string; media?: boolean } | { close: string } | { steps: object[]; where?: 'browser' | 'pages' } | { volume: { by?: number; to?: number; mute?: boolean } }

const any = (...l: string[]) => l.join('|')
/** Said around a command without changing it. */
const BEFORE = any('hey|hi|ok|okay|so|now|just|please|pls|plz|kindly|quickly|can you|could you|would you|will you|i want to|i want you to|let s|lets|bro|bhai|yaar|yar|ar+e|zara|jara|abhi|jaldi( se)?', 'अरे|भाई|यार|प्लीज़?|ज़रा|जरा|अभी|जल्दी( से)?')
const AFTER = any('please|pls|plz|now|right now|quickly|fast|for me|again|once|bro|bhai|yaar|yar|na|zara|jara|abhi|jaldi( se)?|thanks|thank you', 'प्लीज़?|भाई|यार|ना|ज़रा|जरा|अभी|जल्दी( से)?')

/** "Open" before the name, and behind it. The Mac's recognizer writes "kholo" in many ways: "kolo", "colo", "kholoo". */
const OPEN_FIRST = any('open( up)?|launch|start( up)?|run|go to|switch to|bring up|take me to|show( me)?|visit', 'abre|abrir|abra|ouvre|ouvrir|ouvrez|öffne|starte|apri|открой|запусти|відкрий|افتح|打开|開啟|buka|mở|buksan|fungua|otwórz|otevři|deschide|άνοιξε|פתח')
const DO = 'kar|karo|kar do|kardo|kar de|karna|kariye|kar dijiye|kijiye|kara|kar na', DO_ = 'कर|करो|कर दो|कर दे|करना|करिए|कीजिए|कर दीजिए|करा|करें'
const OPEN_LAST = any(`[kc]+h?h?[ou]+l+(o+|na|iye|do|de|en)?( (do|de|dijiye|dijiyega|na))?|(open|start|launch|chalu|on|suru) (${DO})|dikha(o|do| do)?|(par|pe|per) (ja+o|chalo|le chalo)|open`, `खोल|खोलो|खोल दो|खोल दे|खोलना|खोलिए|खोलिये|खोल दीजिए|(ओपन|चालू|स्टार्ट|लॉन्च|शुरू|सुरू) (${DO_})|ओपन|दिखाओ|दिखा दो|(पर|पे) (जाओ|चलो)`,
  // Marathi, Gujarati, Punjabi, Bengali, Odia, Urdu, Tamil, Telugu, Kannada, Malayalam
  'ughad(a|un de|un dya)?|उघड|उघडा|उघडून (दे|द्या)|ખોલો|ખોલ|ખોલી દો|ਖੋਲ੍ਹੋ|ਖੋਲੋ|ਖੋਲ੍ਹ ਦਿਓ|khul(o|un)|খোলো|খুলুন|খোল|খুলে (দাও|দিন)|ଖୋଲ|ଖୋଲନ୍ତୁ|کھولو|کھول دو|کھولیں', 'thi?ra(kkavum|nga)?|open (pannu|pannunga|cheyyi|cheyi|cheyandi|chey|maadi|madi|maadu|madu|cheyyu|cheyyoo)|திற|திறக்கவும்|திறங்க|ஓபன் பண்ணு(ங்க)?|teruvu|teravandi|తెరువు|తెరవండి|ఓపెన్ (చెయ్యి|చేయి|చేయండి)|tere(yiri)?|teri|ತೆರೆ|ತೆರೆಯಿರಿ|ಓಪನ್ ಮಾಡಿ|thurakk(u|oo|uka)|തുറക്കൂ|തുറക്കുക|ഓപ്പൺ ചെയ്യൂ',
  'öffnen|starten|aç|açar mısın|(を ?)?(開いて|ひらいて|開く)|((을|를) ?)?열어( ?줘)?')
const CLOSE_FIRST = any('close|quit|exit', 'cierra|cerrar|ferme|fermer|schließe|schliesse|beende|chiudi|fecha|feche|закрой|закрий|أغلق|اغلق|关闭|關閉|tutup|đóng|isara|zamknij')
const CLOSE_LAST = any(`(band|bandh|close|quit|exit) (${DO})`, `(बंद|बन्द|क्लोज़?|क्विट) (${DO_})`, 'close (pannu|pannunga|cheyyi|cheyi|chey|maadi|madi|cheyyu)|band kara|બંધ કરો|ਬੰਦ ਕਰੋ|বন্ধ করো|বন্ধ করুন|بند کرو|மூடு|మూసివేయి|ಮುಚ್ಚಿ|അടയ്ക്കൂ', 'schließen|beenden|kapat|(を ?)?閉じて|((을|를) ?)?닫아( ?줘)?')

/** Pages everybody knows, by the names people call them. An app of the same name on this computer comes first. */
const INDIA = /^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)
const SITES: Record<string, string> = {
  youtube: 'www.youtube.com', 'youtube music': 'music.youtube.com', google: 'www.google.com', gmail: 'mail.google.com', 'google maps': 'maps.google.com', 'google drive': 'drive.google.com', 'google docs': 'docs.google.com', 'google sheets': 'sheets.google.com', 'google slides': 'slides.google.com', 'google calendar': 'calendar.google.com', 'google photos': 'photos.google.com', 'google meet': 'meet.google.com', 'google translate': 'translate.google.com', gemini: 'gemini.google.com',
  facebook: 'www.facebook.com', instagram: 'www.instagram.com', whatsapp: 'web.whatsapp.com', twitter: 'x.com', linkedin: 'www.linkedin.com', reddit: 'www.reddit.com', pinterest: 'www.pinterest.com', quora: 'www.quora.com', telegram: 'web.telegram.org', discord: 'discord.com/app',
  netflix: 'www.netflix.com', 'prime video': 'www.primevideo.com', hotstar: 'www.hotstar.com', spotify: 'open.spotify.com', twitch: 'www.twitch.tv', amazon: INDIA ? 'www.amazon.in' : 'www.amazon.com', flipkart: 'www.flipkart.com', myntra: 'www.myntra.com', zomato: 'www.zomato.com', swiggy: 'www.swiggy.com', irctc: 'www.irctc.co.in', cricbuzz: 'www.cricbuzz.com',
  github: 'github.com', chatgpt: 'chatgpt.com', claude: 'claude.ai', perplexity: 'www.perplexity.ai', wikipedia: 'www.wikipedia.org', 'stack overflow': 'stackoverflow.com', notion: 'www.notion.so', figma: 'www.figma.com', canva: 'www.canva.com', outlook: 'outlook.live.com', bing: 'www.bing.com', duckduckgo: 'duckduckgo.com',
}
/** Other ways to say or write a name, among them the letters in which Hindi is written. */
const ALSO: Record<string, string> = Object.fromEntries(Object.entries({
  youtube: 'you tube|yt|u tube|utube|यूट्यूब|युट्यूब|यू ट्यूब|यूट्युब', google: 'गूगल', gmail: 'g mail|google mail|जीमेल|जी मेल', facebook: 'face book|fb|फेसबुक|फ़ेसबुक', instagram: 'insta|insta gram|इंस्टाग्राम|इंस्टा|इन्स्टाग्राम', whatsapp: 'whats app|what s app|what sapp|whatsapp web|whatsup|व्हाट्सएप|व्हाट्सऐप|वॉट्सऐप|वाट्सएप|व्हाट्सअप|व्हॉट्सअॅप|वॉट्सएप', twitter: 'ट्विटर', linkedin: 'linked in|लिंक्डइन', telegram: 'टेलीग्राम',
  netflix: 'net flix|नेटफ्लिक्स', amazon: 'अमेज़न|अमेजन|ऐमज़ॉन', flipkart: 'flip kart|फ्लिपकार्ट', spotify: 'स्पॉटिफाई|स्पॉटिफ़ाई', hotstar: 'hot star|jio hotstar|jiohotstar|disney hotstar|हॉटस्टार', 'prime video': 'amazon prime|amazon prime video|प्राइम वीडियो', github: 'git hub', chatgpt: 'chat gpt|chat g p t|चैटजीपीटी|चैट जीपीटी', 'google maps': 'गूगल मैप्स|गूगल मैप', 'google drive': 'गूगल ड्राइव', 'google calendar': 'गूगल कैलेंडर', wikipedia: 'विकिपीडिया',
  chrome: 'google chrome|क्रोम|गूगल क्रोम', safari: 'सफारी|सफ़ारी', brave: 'brave browser|ब्रेव', edge: 'microsoft edge|एज', firefox: 'fire fox|फायरफॉक्स', notes: 'नोट्स', notepad: 'note pad|नोटपैड', calculator: 'कैलकुलेटर|कैल्कुलेटर', calendar: 'कैलेंडर', photos: 'फोटोज|फोटोज़|फ़ोटोज़', camera: 'कैमरा', word: 'microsoft word|ms word|वर्ड', excel: 'microsoft excel|ms excel|एक्सेल', powerpoint: 'power point|microsoft powerpoint|ms powerpoint|पावरपॉइंट', mail: 'मेल', messages: 'मैसेजेस', finder: 'फाइंडर', terminal: 'टर्मिनल', music: 'म्यूजिक|म्यूज़िक',
  'visual studio code': 'vs code|vscode|v s code', ...(WIN ? { 'file explorer': 'explorer|windows explorer|फाइल एक्सप्लोरर', settings: 'windows settings|pc settings|system settings' } : { 'system settings': 'mac settings|system preferences' }),
}).flatMap(([name, all]) => all.split('|').map(a => [a, name])))
/** Words that only say from whom an app is, or that it is one: "Chrome" is "Google Chrome", but "Photo" is not "Photo Booth". */
const MAKER = /^(google|microsoft|apple|adobe|mozilla|system|windows|the|browser|desktop|app|messenger|store|\d+)$/
/** These can also be a part of the app in front, and only the AI sees that. */
const VAGUE = /^(settings?|preferences|options|search|home|menu|files?|folder|window|page|tab|link|account|profile|it|this|that|one|first|second|next|last|सेटिंग्स?|सेटिंग|होम|मेन्यू|फाइल)$/iu
/** Opening and closing these mostly means that something is to be played, or to be silent, and that may come from somewhere else. */
const PLAYING = /^(music|video|song|songs|movie|podcasts?|radio|spotify|youtube music|tv)$/

const BROWSER = 'browser', key = (mac: string, win: string) => [{ do: 'key', key: WIN ? win : mac }], scroll = (direction: string) => [{ do: 'scroll', direction, amount: 14 }]
const THIS = '(this |the |that |my |current |yeh? |is |यह |ये |इस )?'
/** Whole sentences with one meaning. */
const FIXED: [string, Wish][] = [
  [`(open |make |create |add )?(a |an |one |ek |एक )?(new|naya|nayi|नया|नई|नवीन) (tab|टैब|टॅब)( (${OPEN_LAST}|banao|बनाओ))?`, { steps: key('cmd+t', 'ctrl+t'), where: BROWSER }],
  [`(close|shut) ${THIS}tab|${THIS}(tab|टैब) (ko |को )?(${CLOSE_LAST})`, { steps: key('cmd+w', 'ctrl+w'), where: BROWSER }],
  [`(go to |switch to )?(the )?next tab|(agla|agle|अगला|अगले) (tab|टैब)( (par|pe|पर|पे) (jao|जाओ))?`, { steps: key('ctrl+tab', 'ctrl+tab'), where: BROWSER }],
  [`(go to |switch to )?(the )?(previous|last) tab|(pichh?la|pichh?le|पिछला|पिछले) (tab|टैब)( (par|pe|पर|पे) (jao|जाओ))?`, { steps: key('ctrl+shift+tab', 'ctrl+shift+tab'), where: BROWSER }],
  [`(go |take me )?back|go back (one |a )?page|(pee?chh?e|pichh?e|wapas|vapas|vapis) (ja+o|chalo|ja)|(पीछे|वापस) (जाओ|चलो|जा)|zurück|geh zurück|vuelve|atrás|retour`, { steps: key('cmd+[', 'alt+left'), where: 'pages' }],
  [`(go )?forward`, { steps: key('cmd+]', 'alt+right'), where: 'pages' }],
  [`(refresh|reload)( (it|page|${THIS}page))?|(page (ko )?)?(refresh|reload) (${DO})|(पेज (को )?)?(रिफ्रेश|रीफ्रेश|रिलोड|रीलोड) (${DO_})`, { steps: key('cmd+r', 'ctrl+r'), where: BROWSER }],
  [`(scroll|go|move|page) (a bit |a little |a little bit |further |more |thoda |aur )?down( a bit| a little| more| further)?|(thoda |thoda aur |aur |थोड़ा |थोड़ा और |और )?(n(ee?|i+)ch+e+y?|नीचे) (ja+o|chalo|scroll|scroll ${DO.split('|')[1]}|karo|जाओ|चलो|करो|स्क्रॉल करो)|scroll (n(ee?|i+)ch+e+y? )?(${DO})|scroll down (${DO})|खाली जा|khali ja|nach unten( scrollen)?|scroll nach unten|baja|desplázate hacia abajo`, { steps: scroll('down') }],
  [`(scroll|go|move|page) (a bit |a little |a little bit |further |more |thoda |aur )?up( a bit| a little| more| further)?|(thoda |thoda aur |aur |थोड़ा |थोड़ा और |और )?(oo?par|u?pp?ar|upar|ऊपर) (ja+o|chalo|scroll|scroll karo|karo|जाओ|चलो|करो|स्क्रॉल करो)|scroll (upar|oopar) (${DO})|scroll up (${DO})|nach oben( scrollen)?|scroll nach oben|sube`, { steps: scroll('up') }],
  // "End" or "start" alone is too often a part of something else.
  [`(scroll |go )(to )?(the )?(very )?(top|start|beginning)( of (the |this )?page)?|(the )?(very )?top( of (the |this )?page)?`, { steps: key('cmd+up', 'ctrl+home'), where: BROWSER }],
  [`(scroll |go )(to )?(the )?(very )?(bottom|end)( of (the |this )?page)?|(the )?(very )?bottom( of (the |this )?page)?`, { steps: key('cmd+down', 'ctrl+end'), where: BROWSER }],
  [`zoom in( a bit| more)?|zoom (${DO})|(ज़ूम|जूम) (${DO_})`, { steps: key('cmd+=', 'ctrl+='), where: BROWSER }],
  [`zoom out( a bit| more)?`, { steps: key('cmd+-', 'ctrl+-'), where: BROWSER }],
  [`undo( (it|that|this|last step))?|undo (${DO})`, { steps: key('cmd+z', 'ctrl+z') }],
  [`redo( (it|that|this))?|redo (${DO})`, { steps: key('shift+cmd+z', 'ctrl+y') }],
  [`copy( (it|that|this))?|(ise |isko |इसे |इसको )?(copy|कॉपी) (${DO}|${DO_})`, { steps: key('cmd+c', 'ctrl+c') }],
  [`paste( (it|that|this|here|it here))?|(yahan |ise |यहाँ |यहां |इसे )?(paste|पेस्ट) (${DO}|${DO_})`, { steps: key('cmd+v', 'ctrl+v') }],
  [`select (all|everything)|(sab|sab kuch|सब|सब कुछ) (select|सेलेक्ट|सिलेक्ट) (${DO}|${DO_})`, { steps: key('cmd+a', 'ctrl+a') }],
  [`(turn (the |my )?(volume|sound) up|turn (it|this) up|(increase|raise|turn up) (the |my )?(volume|sound)|(volume|sound) up|louder|make it louder|(volume|sound|awaa?[zj]|वॉल्यूम|आवाज़?) (thoda |थोड़ा )?(badha+o|badha do|badhaiye|tez karo|tez kar do|बढ़ाओ|बढ़ा दो|तेज़? करो|तेज़? कर दो|zyada karo|up karo|वाढव|vadhav))( a bit| a little| more)?`, { volume: { by: 0.15 } }],
  [`(turn (the |my )?(volume|sound) down|turn (it|this) down|(decrease|reduce|lower|turn down) (the |my )?(volume|sound)|(volume|sound) down|quieter|make it quieter|(volume|sound|awaa?[zj]|वॉल्यूम|आवाज़?) (thoda |थोड़ा )?(kam karo|kam kar do|ghata+o|ghata do|dheere karo|down karo|कम करो|कम कर दो|घटाओ|घटा दो|धीरे करो|धीमी करो|कमी कर|kami kar))( a bit| a little| more)?`, { volume: { by: -0.15 } }],
  [`(full|max|maximum) (volume|sound)|(volume|sound|वॉल्यूम|आवाज़?) (to )?(full|max|maximum|फुल)( (${DO}|${DO_}))?`, { volume: { to: 1 } }],
  [`mute( (it|this|the sound|the volume|sound|my (mac|pc|computer|laptop)|the (mac|pc|computer|laptop)))?|(mute|म्यूट) (${DO}|${DO_})|(sound|awaa?[zj]|आवाज़?) (off|band|bandh|बंद) (${DO}|${DO_})`, { volume: { mute: true } }],
  [`unmute( (it|this|the sound|sound))?|(unmute|अनम्यूट) (${DO}|${DO_})|(sound|awaa?[zj]) (on|chalu) (${DO})`, { volume: { mute: false } }],
]
const whole = (p: string) => new RegExp(`^(?:${p})$`, 'iu')
const fixed = FIXED.map(([p, w]) => [whole(p), w] as const)
const lead = new RegExp(`^(?:${BEFORE}) (?=.)`, 'iu'), tail = new RegExp(`(?<=.) (?:${AFTER})$`, 'iu')
/** Between a word and a name there is a space, except in languages that write without any. */
const around = (first: string, last: string) => [new RegExp(`^(?:${first})(?: |(?<=[\\u3040-\\u9fff]))(?<name>.+)$`, 'iu'), new RegExp(`^(?<name>.+?)(?: |(?=[\\u3040-\\u9fff\\uac00-\\ud7af]))(?:${last})$`, 'iu')]
const OPENS = around(OPEN_FIRST, OPEN_LAST), CLOSES = around(CLOSE_FIRST, CLOSE_LAST)
const LEVEL = /^(?:(?:set|put|turn|change|make) )?(?:the |my )?(?:volume|sound|awaa?[zj]|वॉल्यूम|आवाज़?) (?:to |at |ko |को )?(\d{1,3}) ?(?:%|percent|प्रतिशत)?(?: (?:par |pe |पर )?(?:karo|kar do|करो|कर दो))?$/iu
/** Verbs that can also mean "play". */
const PLAY = /^(start|run)\b|(chalu|start|on|चालू|स्टार्ट|शुरू|सुरू) \S+( \S+)?$/iu

const clean = (t: string) => t.normalize('NFC').toLowerCase().replace(/[.,!?।。！？、，،؟…¡¿"“”'’‘]+/g, ' ').replace(/\s+/g, ' ').trim()
/** "Don't", in every language. A "na" at the end only asks nicely: "kholo na". */
const NOT = new RegExp(`(^| )(mat|nahi+n?|nai|na(?= )|no|not|never|don ?t|do not|without|मत|नहीं|नही|ना(?= )|न|${NO_WORLD})( |$)`, 'iu')
export const refuses = (t: string) => NOT.test(clean(t))
/** The name alone, the way it is usually written. */
function name(t: string): string {
  const all = t.replace(/^(?:the|my|a|an|app|ek|mera|meri|zara|एक|मेरा|मेरी) (?=.)/iu, '')
  if (VAGUE.test(all)) return ''
  if (ALSO[all]) return ALSO[all]
  const n = all.replace(/(?<=.) (?:app|application|website|web site|site|page|dot com|ko|को|ऐप|एप|वेबसाइट|साइट)$/iu, '').replace(/(?<=\S)(?:\.com| com)$/i, '').trim()
  return ALSO[n] ?? n
}
/** Understands a simple command, or returns null. A name is only what was said here, and still has to exist. */
export function wish(said: string): Wish | null {
  let t = clean(said)
  if (!t || t.length > 60) return null
  for (let was = ''; was !== t;) { was = t; t = t.replace(lead, '').replace(tail, '') }
  for (const [is, w] of fixed) if (is.test(t)) return w
  const level = LEVEL.exec(t)
  if (level && Number(level[1]) <= 100) return { volume: { to: Number(level[1]) / 100 } }
  for (const r of CLOSES) { const x = r.exec(t)?.groups?.name.trim(); if (x) { const n = name(x); return n && n.split(' ').length < 4 ? { close: n } : null } }
  for (const [i, r] of OPENS.entries()) {
    const x = r.exec(t)?.groups?.name.trim()
    if (!x) continue
    // "YouTube in Chrome", "Chrome mein YouTube".
    const two = i ? /^(.+) (?:mein|me|main|par|pe|per|में|पर|पे) (.+)$/iu.exec(x) : /^(.+) (?:in|on|with|using) (.+)$/iu.exec(x), media = PLAY.test(t)
    if (two) { const [a, b] = i ? [two[2], two[1]] : [two[1], two[2]]; return name(a) && name(b) ? { open: name(a), within: name(b) } : null }
    const n = name(x)
    if (n && n.split(' ').length < 4) return { open: n, ...(media ? { media } : {}) }
  }
  return null
}

/** The app that is really called this. */
async function app(n: string): Promise<Target | null> {
  const t = await panel.call<Target>('find', { app: n }, 3000).catch(() => null), plain = (s: string) => clean(s).split(/[\s-]+/).filter(Boolean)
  if (!t?.app) return null
  const want = plain(n), has = plain(ALSO[clean(t.app)] ?? t.app), rest = has.filter(w => !want.includes(w))
  return want.every(w => has.includes(w)) && rest.every(w => MAKER.test(w)) || plain(t.app).join(' ') === want.join(' ') ? t : null
}
/** What to do for it, as the steps the AI would send. Null if this is not so simple after all. */
/** `named`: an app or a page by its name. After a question of the AI that can also be the answer to it. */
export interface Plan { steps?: object[]; volume?: { by?: number; to?: number; mute?: boolean }; named?: true }
export async function plan(said: string): Promise<Plan | null> {
  const w = wish(said)
  if (!w) return null
  if ('volume' in w) return w
  if ('steps' in w) {
    if (!w.where) return { steps: w.steps }
    const front = await panel.call<Target>('target', {}, 3000).catch(() => null)
    return front && (BROWSERS.test(front.bundle) || w.where === 'pages' && /^(com\.apple\.finder|explorer)$/i.test(front.bundle)) ? { steps: w.steps } : null
  }
  if ('close' in w) {
    if (PLAYING.test(w.close)) return null
    const t = await app(w.close)
    return t && !/^(com\.apple\.finder|explorer)$/i.test(t.bundle) ? { steps: [{ do: 'close', app: t.app }], named: true } : null
  }
  if (w.media && PLAYING.test(w.open)) return null
  const site = Object.hasOwn(SITES, w.open) ? `https://${SITES[w.open]}` : ''
  if (w.within) {
    const b = await app(w.within)
    return b && site && BROWSERS.test(b.bundle) ? { steps: [{ do: 'open', url: site, app: b.app }], named: true } : null
  }
  const t = await app(w.open)
  return t ? { steps: [{ do: 'open', app: t.app }], named: true } : site ? { steps: [{ do: 'open', url: site }], named: true } : null
}
