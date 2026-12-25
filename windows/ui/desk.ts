import { blocks } from './answer.ts'
import { fresh, headline, missing, mood, phase, pretty, ready, signedOut, spirit as feels, waits, working, type Account, type Board, type Entry, type Page, type Personal, type Step } from './board.ts'
import { act, bridge } from './bridge.ts'
import { fill, h, own, type Kid } from './dom.ts'
import { WEARS } from './figure.ts'
import { badge, cross, emblem, icon, main, pill, ring, sign, THEMES, wear, wide } from './look.ts'
import { EXTRAS, Life, species, SPECIES } from './pet.ts'
import { face, Perch, Stage } from './petviews.ts'
import { Logo, Spirit } from './spirit.ts'

// The window: everything that needs room. What you asked for today, getting it ready, your accounts, your pet and the settings. The same pages as native/Desk.swift and
// native/Pages.swift on the Mac. The agent works in whatever app is in front, so this window gets out of the way as soon as the agent needs the screen.

let b: Board = fresh()
const desk = document.getElementById('desk')!, spirit = new Spirit(), life = new Life(), perch = new Perch(life, 56), stage = new Stage()
const logos = new Map<number, Logo>()
const logo = (side: number) => { let l = logos.get(side); if (!l) logos.set(side, l = new Logo(side, spirit)); spirit.wakes = () => l.wake(); return l }

// ---------- what the pages are made of ----------
const soft = (text: string, size = 13, more: Record<string, string> = {}) => h('p', { class: 'soft', style: { 'font-size': `${size}px`, ...more } }, text)
const line = () => h('div', { class: 'rule' })
const row = (name: string, about: string, content: Kid) => h('div', { class: 'row', key: `row ${name}` }, h('div', { class: 'grow' }, h('div', { style: { 'font-weight': 500 } }, name), about && soft(about, 12)), h('div', { class: 'what' }, content))
/** One of several words, of which one counts. */
function segments(name: string, options: [string, string][], value: string, pick: (v: string) => void, cls = '') {
  return h('div', { class: `segments ${cls}`, role: 'group', 'aria-label': name, key: `segments ${name}`, made: (e: HTMLElement) => new ResizeObserver(() => slide(e)).observe(e) }, h('i', { key: 'on', class: 'thumb' }),
    ...options.map(([id, title]) => h('button', { key: id, type: 'button', class: id === value ? 'on' : '', title, 'aria-label': `${name}: ${title}`, 'aria-pressed': String(id === value), onclick: () => pick(id) }, title)))
}
/** The light behind the chosen word glides to it. */
function slide(e: HTMLElement) {
  const on = e.querySelector<HTMLElement>('button.on'), t = e.querySelector<HTMLElement>('.thumb')
  if (!t) return
  t.style.opacity = on ? '1' : '0'
  if (on) { t.style.width = `${on.offsetWidth}px`; t.style.height = `${on.offsetHeight}px`; t.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`; requestAnimationFrame(() => t.classList.add('glides')) }
}
/** Colours to choose from. */
const dots = (names: string[], colors: [string, string][], value: number, pick: (i: number) => void) => h('div', { class: 'dots' }, ...names.map((n, i) => h('button', { key: n, type: 'button', class: i === value ? 'on' : '', title: n, 'aria-label': n, 'aria-pressed': String(i === value), onclick: () => pick(i) }, h('i', { style: { background: `linear-gradient(135deg, ${colors[i].join(',')})` } }))))
/** One line to write in. */
const word = (key: string, text: string, hint: string, set: (t: string) => void) => h('input', { key, class: 'well word', type: 'text', maxlength: 24, placeholder: hint, 'aria-label': hint, spellcheck: 'false', made: (e: HTMLInputElement) => { e.value = text; words.set(key, e) }, oninput: (e: Event) => set((e.target as HTMLInputElement).value), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') (e.target as HTMLElement).blur() } })
const words = new Map<string, HTMLInputElement>()
const note = (text: string, problem: boolean, size = 14) => h('div', { class: 'note', style: { 'font-size': `${size}px` } }, problem && sign('!', 14), h('span', null, text))
const me = (change: Partial<Personal>) => { b = { ...b, me: { ...b.me, ...change } }; act('me', change); render() }
const title = (name: string, about: string, host?: Logo) => h('header', { class: 'heading' }, h('div', { class: 'grow' }, h('h1', null, name), soft(about, 14, { 'margin-top': '5px' })), host && h('div', { class: 'host', style: { width: '92px', height: '92px' } }, own(host.canvas)))
/** A page scrolls as soon as the window is too small for it. */
const page = (name: Page, ...kids: Kid[]) => h('main', { key: name, class: 'page scroll melt', leave: 120 }, h('div', { class: 'sheet' }, ...kids))

// ---------- getting ready ----------
const LIMITED = 'It asks before terminals, Windows settings and code apps'
function setup(): Kid {
  const left = missing(b), done = b.connected && !left.length, out = signedOut(b), mine = b.accounts.find(a => a.id === b.agent), now = (s: Step) => b.connected && left[0] === s, host = logo(92)
  const task = (n: number, name: string, about: string, is: boolean, next: boolean, button: Kid) => h('div', { class: 'task', key: `task ${name}` }, h('span', { class: `number${is ? ' done' : next ? ' next' : ''}` }, is ? sign('check', 13, 3.4) : String(n)), h('div', { class: 'grow' }, h('div', { style: { 'font-weight': 600 } }, name), soft(about)), button)
  const way = (id: string, name: string, about: string, kind: string) => h('button', { type: 'button', class: `press ${kind} way`, 'aria-label': `${name}. ${about}`, onclick: () => act('access', id) }, h('span', { style: { 'font-weight': 600 } }, name), h('span', { style: { 'font-size': '13px', opacity: '.8' } }, about))
  const account = !mine ? 'Whose AI does the thinking' : out ? (mine.state === 'checking' ? 'Looking for one on this PC…' : 'Whose AI does the thinking') : `${mine.title}. ${mine.detail}`, voice = b.speech
  return page('setup',
    title(done ? 'You’re all set' : 'Hi, I’m OpenDive', done ? `Click me at the top of the screen and say what to do, or type it. ${pretty(b.shortcut)} brings me from anywhere.` : 'Let’s get me ready. You do this once. After that I work whenever you call me.', host),
    h('div', { class: 'box' },
      task(1, 'Your AI account', account, b.connected && !out, now('account'), b.connected && !out && pill('Change', () => act('page', 'accounts'), 'bare', true)),
      out && h('div', { key: 'first', style: { padding: '0 14px 14px 42px' } }, ...accounts(true)),
      line(),
      task(2, 'How much it may do', b.access === 'full' ? 'Everything you ask for, in any app' : b.access === 'screen' ? LIMITED : 'You are asked only this once', b.access !== 'none', now('access'), b.access !== 'none' && pill('Change', () => act('page', 'settings'), 'bare', true)),
      b.access === 'none' && h('div', { key: 'ways', class: 'ways' }, way('full', 'Complete access', 'Does what you say, in any app, without asking', 'strong'), way('screen', 'Limited access', 'Asks before terminals, Windows settings and code apps', 'soft'),
        soft(`It sees your screen and uses your mouse and keyboard. Pictures of the screen go to ${mine?.title ?? 'the AI you chose'}. Text on a page can try to trick it, so stay nearby.`, 12, { 'margin-top': '2px' })),
      line(),
      task(3, 'Hear you', 'Microphone. Without it you type', b.micAllowed, done && !b.micAllowed, !b.micAllowed && pill('Allow', () => act('allow', 'mic'), done ? 'strong' : 'soft', true)),
      line(),
      task(4, 'Understand you', voice.problem || (voice.ready ? 'Hindi, English and both mixed, on this PC' : voice.loading == null ? 'Its ears for Hindi and English are loaded once' : `Loading its ears for Hindi and English: ${Math.round(voice.loading * 100)} %`), voice.ready, done && b.micAllowed && !voice.ready,
        !voice.ready && (voice.loading == null ? pill(voice.problem ? 'Try again' : 'Load', () => act('speech', 'load'), 'soft', true) : h('div', { class: 'load' }, h('i', { style: { width: `${voice.loading * 100}%` } }))))),
    b.notice && h('div', { key: 'notice', class: 'aside' }, h('div', { class: 'grow', style: { 'padding-top': '5px' } }, note(b.notice, b.stuck || b.status === 'error')), b.stuck && pill('Try again', () => act('again'), 'strong', true)),
    h('button', { key: 'start', type: 'button', class: `press ${done ? 'strong' : 'soft'} long`, onclick: () => act('start') }, done ? 'Start' : 'Finish later'))
}

// ---------- the first page ----------
let text = '', field: HTMLTextAreaElement | null = null
function send() { const t = text.trim(); if (!t) return; write(''); act('desk', t) }
function write(t: string) { text = t; if (field && field.value !== t) field.value = t; render() }
/** Who thinks, how much it may do, and what brings it. Each leads to where you change it. */
function facts(): Kid {
  const a = b.accounts.find(a => a.id === b.agent), full = b.access === 'full', fact = (what: string, name: string, help: string, to: Page) => h('button', { key: help, type: 'button', class: 'press soft fact', title: help, 'aria-label': `${name}. ${help}`, onclick: () => act('page', to) }, sign(what, 14), name)
  return h('div', { key: 'facts', class: 'facts' }, a && fact('stars', a.title, 'Change the account', 'accounts'), fact(full ? 'shield' : 'guard', full ? 'Complete access' : 'Limited access', 'Change how much it may do', 'settings'), fact('keys', pretty(b.shortcut), 'Change the shortcut', 'settings'))
}
function home(): Kid {
  const hour = new Date().getHours(), part = hour < 5 ? 'Hello' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening', p = phase(b), n = missing(b).length, empty = !text.trim(), busy = working(b)
  const says = p === 'starting' ? 'Starting…' : p === 'stuck' ? b.notice : p === 'setup' ? (n === 1 ? 'One step is left before it can start.' : `${n} steps are left before it can start.`) : p === 'idle' ? 'I’m OpenDive. What should I do on your PC?' : headline(b)
  const hint = busy ? 'Change direction…' : 'Type it, or click the microphone and say it', talk = () => act('desk-talk', b.mic ? 'off' : 'on')
  return h('main', { key: 'home', class: 'page scroll melt', leave: 120 }, h('div', { class: `sheet home${b.log.length ? '' : ' middle'}` },
    h('button', { key: 'logo', type: 'button', class: 'big', title: b.mic ? 'Stop listening' : 'Talk', 'aria-label': b.mic ? 'Stop listening' : 'Talk', onclick: () => { spirit.hop(); talk() }, onpointerdown: () => spirit.hold(true) }, own(logo(120).canvas)),
    h('h1', { key: 'hello', style: { 'font-size': '28px', 'margin-top': '10px' } }, b.me.who ? `${part}, ${b.me.who}` : part), h('p', { key: 'says', class: 'soft', style: { 'font-size': '15px', 'margin-top': '5px', 'overflow-wrap': 'anywhere' } }, says),
    p === 'setup' && pill('Finish the setup', () => act('page', 'setup'), 'strong', false, { key: 'finish', style: { 'margin-top': '16px' } }), p === 'stuck' && pill('Try again', () => act('again'), 'strong', false, { key: 'again', style: { 'margin-top': '16px' } }),
    b.connected && !n && facts(),
    h('div', { key: 'field', class: 'field well' }, b.me.pet && own(perch.canvas, { key: 'pet', class: 'perch', title: b.me.name || 'Click for a trick' }),
      h('textarea', { key: 'text', rows: 1, placeholder: hint, 'aria-label': hint, spellcheck: 'false', made: (e: HTMLTextAreaElement) => { field = e; e.value = text; requestAnimationFrame(() => e.focus()) }, oninput: () => write(field!.value), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } } }),
      !empty ? main('up', 'Send', send, 32) : busy ? main('stop', 'Stop', () => act('stop'), 32) : main(b.mic ? 'stop' : 'mic', b.mic ? 'Stop listening' : 'Say it. Hindi, English or both mixed', talk, 32)),
    b.log.length > 0 && today()))
}
/** What you asked for since the app was opened, the newest first. */
function today(): Kid {
  const mark = (e: Entry): [string, string] => (e.state === 'done' ? ['Done', 'var(--mint)'] : e.state === 'stopped' ? ['Stopped', 'var(--soft)'] : e.state === 'error' ? ['Did not work', 'var(--amber)'] : [working(b) ? 'Working' : 'Waiting', 'var(--accent)'])
  return h('section', { key: 'today', class: 'today' }, h('div', { class: 'head-line' }, h('span', { class: 'grow', style: { 'font-weight': 600, 'padding-left': '4px' } }, 'Today'), pill('Clear', () => act('forget'), 'bare', true, { title: 'Forget this list. It is never saved anyway' })),
    ...b.log.toReversed().map(e => { const [state, color] = mark(e); return h('article', { key: String(e.id), class: 'box entry' },
      h('div', { class: 'entry-top' }, emblem(e.spoken ? 'wave' : 'keys', 28),
        // What you said is not shown, only that you said something.
        h('span', { class: 'grow asked' }, e.spoken ? 'Spoken request' : e.asked), badge(state, color), h('span', { class: 'soft', style: { 'font-size': '12px' } }, new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))),
      e.reply && h('div', { class: 'reply' }, blocks(e.reply, 14))) }))
}

// ---------- accounts ----------
const accounts = (first: boolean) => b.accounts.map(a => person(a, first))
const MARKS: Record<string, string> = { claude: 'burst', codex: 'hive', gemini: 'spark' }
function person(a: Account, first: boolean): Kid {
  const mine = a.id === b.agent, use = ready(a), say = (what: string, know: string) => { if (!know) act(what, a.id); else act('confirm', b.confirm === `${a.id} ${what}` ? '' : `${a.id} ${what}`) }
  const p = (t: string, kind: 'soft' | 'strong' | 'bare', go: () => void) => pill(t, go, kind, true, { key: t, title: `${t}: ${a.title}`, 'aria-label': `${t}: ${a.title}` }), signin = () => say('signin', a.signin)
  const button = a.state === 'out' ? p('Sign in', first && mine ? 'strong' : 'soft', signin) : a.state === 'missing' ? p('Install', 'soft', () => say('install', a.install)) : a.state === 'signing' || a.state === 'installing' ? p('Cancel', 'bare', () => act('cancel', a.id))
    : a.state === 'in' && mine && !first ? p('Sign out', 'bare', () => say('signout', a.signout)) : (a.state === 'in' || a.state === 'unknown') && !mine ? p('Use', first ? 'strong' : 'soft', () => act('agent', a.id)) : a.state === 'unknown' ? p('Sign in', 'soft', signin) : null
  // Asks first if there is something to know or to choose.
  const c = b.confirm, ask: [what: string, know: string, yes: [string, string][]] | null = c === `${a.id} signin` && ['out', 'unknown'].includes(a.state) ? ['signin', a.signin, a.ways.length ? a.ways.map(w => [w.title, `${a.id} ${w.id}`]) : [['Continue', a.id]]]
    : c === `${a.id} install` && a.state === 'missing' ? ['install', a.install, [['Download and install', a.id]]] : c === `${a.id} signout` && a.state === 'in' ? ['signout', a.signout, [['Sign out', a.id]]] : null
  // It is chosen, and you are signed in there.
  const used = mine && a.state === 'in'
  return h('div', { key: a.id, class: first ? 'person' : `person box own-card${used ? ' used' : ''}`, role: 'group', 'aria-label': `${a.title}, ${a.detail}` },
    // Anywhere on the row chooses an account that can be used.
    h('div', { class: 'person-top', onclick: (e: MouseEvent) => { if (use && !mine && !(e.target as Element).closest('button')) act('agent', a.id) } },
      first ? h('span', { class: `mark${mine && use && !waits(a) ? ' on' : waits(a) ? ' wait' : ''}` }, waits(a) ? ring(16, { class: a.state === 'signing' ? 'accent' : '' }) : mine && use ? sign('check', 12, 3.4) : null) : emblem(MARKS[a.id] ?? 'stars', 42, used),
      h('div', { class: 'grow' }, h('div', { class: 'named' }, a.title, !first && (waits(a) ? ring(13, { class: 'accent' }) : used && badge('In use', 'var(--mint)'))), h('p', { class: 'soft', style: { 'font-size': '13px', color: a.problem ? 'var(--amber)' : null } }, a.detail)), button),
    ask && h('div', { key: ask[0], class: 'ask melt' }, h('p', { style: { 'font-size': '13px', color: 'var(--body)' } }, ask[1]),
      h('div', { class: 'pair', style: { padding: '10px 0 0' } }, wide('Not now', () => act('confirm', ''), 'soft'), ...ask[2].map(([t, v], i) => wide(t, () => { act('confirm', ''); act(ask[0], v) }, i ? 'soft' : 'strong')))))
}
const people = () => page('accounts', title('Accounts', 'Whose AI does the thinking. You can change it at any time.'), h('div', { class: 'people' }, ...accounts(false)),
  b.notice && h('div', { key: 'notice', class: 'aside' }, note(b.notice, false)),
  h('div', { class: 'promise' }, sign('lock', 16), h('div', null, h('b', { style: { 'font-size': '13px' } }, 'OpenDive never sees your password'), soft('You sign in with your browser, and the company’s own program keeps that.', 13, { 'margin-top': '3px' }))))

// ---------- the pet and the look ----------
const cell = (name: string, on: boolean, go: () => void, what: Kid) => h('button', { key: name, type: 'button', class: `press bare cell${on ? ' on' : ''}`, title: name, 'aria-label': name, 'aria-pressed': String(on), onclick: go }, what)
/** A small picture of a pet, painted again only when it would look different. */
const portrait = (p: Personal) => h('canvas', { key: 'face', 'data-look': JSON.stringify([p.pet, p.coat, p.extra, p.theme, p.glass]), style: { width: '48px', height: '48px' } })
const painted = new WeakMap<Element, string>()
function paint() { for (const c of desk.querySelectorAll<HTMLCanvasElement>('canvas[data-look]')) { const l = `${c.dataset.look} ${devicePixelRatio}`; if (painted.get(c) === l) continue; painted.set(c, l); const [pet, coat, extra, theme, glass] = JSON.parse(c.dataset.look!); face(c, { ...b.me, pet, coat, extra, theme, glass }, 48) } }
function look(): Kid {
  const m = b.me, s = species(m.pet), hexes = (n: number) => `#${n.toString(16).padStart(6, '0')}`
  return page('look', title('Pet and look', 'A little company while it works, the colour of the logo and the glass, and what it calls you.'),
    h('div', { class: 'sea-box' }, own(stage.canvas), m.pet ? pill('Treat', () => stage.life.play('eat'), 'soft', true, { key: 'treat', class: 'treat', title: 'Give it something to eat' }) : h('div', { class: 'empty' }, h('b', { style: { 'font-size': '17px' } }, 'Some company?'), h('span', { style: { 'font-size': '13px', color: 'var(--body)' } }, 'Pick a pet. It sits on the bar and swims along while I work.'))),
    h('div', { class: 'cells', style: { 'margin-top': '10px' } }, cell('No pet', !m.pet, () => me({ pet: '' }), h('i', { class: 'none' })), ...SPECIES.map(x => cell(x.title, m.pet === x.id, () => { if (m.pet === x.id) return stage.life.trick(); me({ pet: x.id, coat: 0 }); stage.life.play('hello') }, portrait({ ...m, pet: x.id, coat: m.pet === x.id ? m.coat : 0, extra: 'none' })))),
    s && h('div', { key: 'extras', class: 'cells melt', style: { 'margin-top': '5px' } }, ...EXTRAS.map(([id, t]) => cell(t, m.extra === id, () => { me({ extra: id }); stage.life.play('jump') }, portrait({ ...m, extra: id })))),
    h('div', { class: 'box', style: { 'margin-top': '16px' } },
      ...(s ? [row('Fur', '', dots(s.coats.map((_, i) => `Fur ${i + 1}`), s.coats.map(c => [hexes(c.main), hexes(s.id === 'panda' ? c.dark : c.light)]), m.coat, i => { me({ coat: i }); stage.life.play('spin') })), line(), row('Its name', '', word('name', m.name, 'Give it a name', t => me({ name: t }))), line(),
        row('While it works', '', segments('While it works', [['yes', 'Swims along'], ['no', 'Stays here']], m.swims ? 'yes' : 'no', v => me({ swims: v === 'yes' }))), line()] : []),
      row('Glass', '', segments('Glass', [['white', 'White'], ['dark', 'Dark']], m.glass, v => me({ glass: v }))), line(),
      row('Colour', '', dots(THEMES.map(t => t.title), THEMES.map(t => [hexes(WEARS[t.id].fur[4]), hexes(WEARS[t.id].fur[2])]), THEMES.findIndex(t => t.id === m.theme), i => me({ theme: THEMES[i].id }))), line(),
      row('Your name', '', word('who', m.who, 'What should I call you?', t => me({ who: t })))))
}

// ---------- settings ----------
let own_: HTMLTextAreaElement | null = null
const save = () => { if (own_ && own_.value !== b.instructions) act('instructions', own_.value) }
function twice(): string {
  const { twice: t, part } = b.speech
  return t === 'off' ? 'A second listener catches what the first one mishears. Loads 1.5 GB once' : t === 'loading' ? `Loading the second listener: ${Math.round(part * 100)} %. You can talk meanwhile` : t === 'on' ? 'Two listeners on this PC, so that it hears exactly what you say' : 'The second listener comes by itself, if this PC is quick enough. 1.5 GB, once'
}
function settings(): Kid {
  const u = b.update, busy = ['checking', 'getting', 'restarting'].includes(u.state), get = u.state === 'ready'
  const version = u.state === 'off' ? 'This copy does not get updates' : u.state === 'checking' ? 'Looking for a newer one…' : u.state === 'current' ? 'This is the newest one' : u.state === 'getting' ? `Getting ${u.version} ready. You can go on` : get ? (working(b) ? `${u.version} is ready, once the task is done` : `${u.version} is ready`) : u.state === 'restarting' ? 'Restarting…' : u.state === 'error' ? u.text : 'New ones come by themselves'
  return page('settings', title('Settings', 'How carefully it thinks, how much it may do, and how you call it.'),
    h('div', { class: 'box' },
      row('Thinking', 'Careful is slower and better at hard tasks', segments('Thinking', [['fast', 'Fast'], ['smart', 'Careful']], b.model, v => act('model', v))), line(),
      row('Mouse', 'How fast it moves the pointer', segments('Mouse speed', [['deliberate', 'Calm'], ['balanced', 'Balanced'], ['fast', 'Fast']], b.speed, v => act('speed', v))), line(),
      row('Access', b.access === 'full' ? 'It does what you say, in any app' : b.access === 'screen' ? LIMITED : 'It does nothing on this PC', segments('Access', [['full', 'Complete'], ['screen', 'Limited'], ['none', 'Off']], b.access, v => act('access', v))), line(),
      ...(b.speech.twice === 'slow' ? [] : [row('Listens twice', twice(), segments('Listens twice', [['yes', 'On'], ['no', 'Off']], b.speech.twice === 'off' ? 'no' : 'yes', v => act('twice', v))), line()]),
      row('Reads aloud', 'Answers to what you said, in your language', segments('Reads aloud', [['yes', 'When I speak'], ['no', 'Never']], b.aloud ? 'yes' : 'no', v => act('aloud', v))), line(),
      row('Shortcut', 'Brings it from any app', segments('Shortcut', ['ctrl+space', 'ctrl+alt+space', 'ctrl+shift+space', 'ctrl+shift+k'].map(k => [k, pretty(k)]), b.shortcut, v => act('shortcut', v), 'two')), line(),
      row(`Version ${b.version}`, version, busy ? h('span', { style: { 'margin-right': '6px', display: 'flex' } }, ring(16)) : get ? pill('Restart to Update', () => act('update', 'restart'), 'strong', true, { disabled: working(b) }) : u.state !== 'off' && pill(u.state === 'error' ? 'Try again' : 'Check for Updates', () => act('update', 'check'), 'soft', true))),
    b.notice && h('div', { key: 'notice', class: 'aside' }, note(b.notice, true, 13)),
    h('h2', { key: 'own' }, 'Your own instructions'),
    h('textarea', { key: 'instructions', class: 'well own scroll', placeholder: 'For example: use Outlook for email', 'aria-label': 'Your own instructions', spellcheck: 'false', made: (e: HTMLTextAreaElement) => { own_ = e; e.value = b.instructions }, onblur: save }),
    pill('Quit OpenDive', () => { save(); act('quit') }, 'soft', false, { key: 'quit', style: { 'margin-top': '24px' } }))
}

// ---------- everything together ----------
const PAGES: [Page, string][] = [['setup', 'Setup'], ['home', 'Home'], ['accounts', 'Accounts'], ['look', 'Pet and look'], ['settings', 'Settings']]
let shown: Page | null = null
function render() {
  wear(b.me.theme, b.me.glass === 'dark')
  const left = b.connected && missing(b).length > 0
  if (shown === 'settings' && b.page !== 'settings') save()
  if (shown !== b.page) { shown = b.page; field = null; own_ = null }
  // The first page is only there while something is missing, or while you are on it.
  const tabs = PAGES.filter(([p]) => p !== 'setup' || b.page === 'setup' || left)
  fill(desk, [
    h('nav', { key: 'tabs' }, segments('Pages', tabs, b.page, v => act('page', v), `tabs${left && b.page !== 'setup' ? ' todo' : ''}${b.update.state === 'ready' && b.page !== 'settings' ? ' newer' : ''}`), h('div', { class: 'corner' }, icon('minus', 'Minimise', () => act('small'), 26), cross('Close the window', () => act('shut'), 26))),
    b.page === 'setup' ? setup() : b.page === 'accounts' ? people() : b.page === 'look' ? look() : b.page === 'settings' ? settings() : home(),
  ])
  for (const e of desk.querySelectorAll<HTMLElement>('.segments')) slide(e)
  const done = b.connected && !left
  if (b.page === 'home') logo(120).set(b.me.theme, feels(b)); else if (b.page === 'setup') logo(92).set(b.me.theme, done ? 'rest' : feels(b))
  spirit.show(b.deskSeen)
  if (b.page === 'home' && b.me.pet) perch.set(b.me, mood(b), false, b.deskSeen)
  if (b.page === 'look') { stage.set(b.me, b.deskSeen); paint() }
  for (const [k, e] of words) if (e.isConnected && e !== document.activeElement) { const v = k === 'name' ? b.me.name : b.me.who; if (e.value !== v) e.value = v }
  if (own_ && own_ !== document.activeElement && own_.value !== b.instructions) own_.value = b.instructions
}

// ---------- the pointer and the keys ----------
addEventListener('pointermove', e => {
  perch.pointer = { x: e.clientX, y: e.clientY }
  const l = desk.querySelector<HTMLElement>('.page:not(.gone) .logo'), r = l?.getBoundingClientRect()
  spirit.look(r ? { dx: e.clientX - r.left - r.width / 2, dy: e.clientY - r.top - r.height / 2 } : null, r ? r.width / 1.72 * 0.44 : 32)
})
document.addEventListener('pointerleave', () => { spirit.look(null); perch.pointer = null })
addEventListener('pointerup', () => spirit.hold(false))
/** The window can be taken wherever nothing else is. */
let held: { x: number; y: number } | null = null
desk.addEventListener('pointerdown', e => { const t = e.target as HTMLElement; if (e.button === 0 && !t.closest('button, input, textarea, a, canvas, .asked, .reply') && !(t.classList.contains('scroll') && e.offsetX > t.clientWidth)) { held = { x: e.screenX, y: e.screenY }; act('carry', 'start') } })
addEventListener('pointermove', e => { if (held) { if (!e.buttons) { held = null; return } act('carry', [e.screenX - held.x, e.screenY - held.y]) } })
addEventListener('pointerup', () => { held = null })
addEventListener('click', e => { const a = (e.target as Element).closest('a'); if (a) { e.preventDefault(); act('link', a.href) } })
addEventListener('keydown', e => {
  // An input method, for example for Hindi, closes its list with Esc.
  if (e.key === 'Escape' && !e.isComposing) act('escape', b.confirm ? 'confirm' : 'desk')
  if ((e.ctrlKey || e.metaKey) && e.key === 'w') act('shut')
})
addEventListener('contextmenu', e => { if (!(e.target as Element).closest('input, textarea')) e.preventDefault() })
addEventListener('blur', save); addEventListener('beforeunload', save)

bridge.on(m => {
  if ('board' in m) { b = { ...b, ...m.board }; return render() }
  if (!('play' in m)) return
  if (m.play === 'level') { for (const l of logos.values()) l.voice = m.level ?? 0; perch.voice = m.level ?? 0 }
  if (m.play === 'rise') { spirit.rise(); life.play('hello') }
  if (m.play === 'focus') field?.focus()
})
render(); act('here', 'desk')
