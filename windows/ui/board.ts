import type { Mood } from './spirit.ts'

// Everything there is to show, the same as native/Board.swift on the Mac. The app owns it, and the pages get every change.
// The words you say are never kept here: while it listens, you only see that it hears you.

export interface Choice { id: string; title: string; detail?: string }
export interface Ask { id: string; title: string; detail: string; choices: Choice[] }
/** One of the companies whose AI can do the work, and whether you are signed in there. */
export interface Account {
  /** checking, unknown, missing (its program is not installed), out, in, signing, installing or leaving */
  id: string; title: string; company: string; state: string; detail: string; problem: boolean
  /** What to know before each of these. Empty: nothing. */
  install: string; signin: string; signout: string
  ways: { id: string; title: string }[]
}
/** `until`: a moment in milliseconds. */
export interface Review { text: string; until: number; seconds: number }
export interface Shape { id: number; kind: string; x: number; y: number; x2: number; y2: number; text: string; color: string }
/** What you asked for, and how it went. Never saved. */
export interface Entry { id: number; at: number; spoken: boolean; asked: string; state: 'running' | 'done' | 'stopped' | 'error'; reply: string }
/** What you have made your own. */
export interface Personal {
  who: string; theme: string
  /** white, with dark text, or dark, with white text */
  glass: string
  /** The kind of pet. Empty: none. Until you choose, it is the otter. */
  pet: string; coat: number; extra: string; name: string
  /** It comes out and swims next to the agent's pointer. Otherwise it stays next to the logo. */
  swims: boolean
}
export const PERSONAL: Personal = { who: '', theme: 'cream', glass: 'white', pet: 'otter', coat: 0, extra: 'none', name: '', swims: true }

export type Page = 'setup' | 'home' | 'accounts' | 'look' | 'settings'
export type Phase = 'starting' | 'stuck' | 'setup' | 'asking' | 'working' | 'listening' | 'idle'
export type Card = 'review' | 'question' | 'answer' | 'notice' | 'drawn'
export type Step = 'account' | 'access' | 'screen' | 'control' | 'speech'

export interface Board {
  connected: boolean
  /** It could not be started, and trying again waits for you. */
  stuck: boolean
  /** idle, running, waiting (for your answer) or error */
  status: string
  /** The current step in a few words, for example "Opening Edge". */
  doing: string
  /** The answer, as Markdown, and a short message from the app itself. */
  reply: string; notice: string
  /** You are using the mouse or keyboard, so the agent waits. */
  you: boolean
  ask: Ask | null; review: Review | null

  mic: boolean
  /** Someone is speaking right now. */
  hearing: boolean
  /** True for a moment after an instruction was understood. */
  heard: boolean
  /** It reads its answer to you. */
  speaking: boolean
  /** The bar is open for you to write in. */
  writing: boolean

  /** The logo is there. */
  up: boolean
  /** Nothing has to be drawn while the PC is locked. */
  seen: boolean
  /** The pointer is over it. */
  over: boolean
  /** You have moved it away from its usual place. */
  moved: boolean

  /** What Windows allows. */
  screen: boolean; control: boolean; micAllowed: boolean
  me: Personal
  /** The pet has fallen asleep, because nothing has happened for a while. */
  asleep: boolean

  page: Page
  /** The window is there, and it is the one you are using. */
  deskSeen: boolean; deskKey: boolean
  log: Entry[]
  accounts: Account[]
  /** What was pressed for an account and still needs a yes, for example "gemini signin". */
  confirm: string
  agent: string; model: string; speed: string; access: string; shortcut: string; instructions: string
  /** It reads answers aloud when you spoke. */
  aloud: boolean
  /** How far the download of the speech model is, from 0 to 1. Null: nothing is loading. */
  speech: { ready: boolean; loading: number | null; problem: string; /** The second listener: off, waiting, loading (`part` of it), on, or slow (not on this PC). */ twice: string; part: number }
  shapes: Shape[]
  /** Which version this is, and what is known about a newer one: off (nothing yet), checking, current, ready (it can be downloaded) or error. */
  version: string; update: { state: string; version: string; text: string }
}
export const fresh = (): Board => ({
  connected: false, stuck: false, status: 'idle', doing: '', reply: '', notice: '', you: false, ask: null, review: null,
  mic: false, hearing: false, heard: false, speaking: false, writing: false, up: false, seen: true, over: false, moved: false,
  screen: true, control: true, micAllowed: true, me: { ...PERSONAL }, asleep: false, page: 'home', deskSeen: false, deskKey: false, log: [],
  accounts: [], confirm: '', agent: 'claude', model: 'fast', speed: 'balanced', access: 'none', shortcut: 'ctrl+space', instructions: '', aloud: true, speech: { ready: true, loading: null, problem: '', twice: 'waiting', part: 0 }, shapes: [], version: '1.0.0', update: { state: 'off', version: '', text: '' },
})

export const ready = (a: Account) => ['checking', 'unknown', 'in'].includes(a.state)
export const waits = (a: Account) => ['checking', 'signing', 'installing', 'leaving'].includes(a.state)
export const working = (b: Board) => b.status === 'running' || b.status === 'waiting'
/** Nobody is signed in with the AI you chose, so nothing can be done yet. */
export const signedOut = (b: Board) => { const a = b.accounts.find(a => a.id === b.agent); return !!a && !ready(a) }
/** What has to be done once before it can start, in this order. */
export const missing = (b: Board): Step[] => ([['account', signedOut(b)], ['access', b.access === 'none'], ['screen', !b.screen], ['control', !b.control]] as [Step, boolean][]).filter(([, open]) => open).map(([s]) => s)
/** How much it may do is asked in the window, together with everything else that is needed once. */
export const question = (b: Board) => (b.ask && b.ask.id !== 'access' ? b.ask : null)
export function phase(b: Board): Phase {
  if (!b.connected) return b.stuck ? 'stuck' : 'starting'
  if (b.review || question(b)) return 'asking'
  return working(b) ? 'working' : missing(b).length ? 'setup' : b.mic ? 'listening' : 'idle'
}
/** What can open at the bar. */
export function card(b: Board): Card | null {
  if (b.review) return 'review'
  if (question(b)) return 'question'
  if (phase(b) === 'starting') return null
  // The pages of the window show such messages themselves.
  return b.reply ? 'answer' : b.notice && !b.deskKey ? 'notice' : b.shapes.length ? 'drawn' : null
}
export type PetMood = 'asking' | 'sad' | 'watching' | 'busy' | 'hearing' | 'listening' | 'asleep' | 'idle'
/** What the pet feels like. */
export function mood(b: Board): PetMood {
  const p = phase(b)
  if (p === 'asking') return 'asking'
  if (b.status === 'error' || p === 'stuck') return 'sad'
  if (working(b)) return b.you ? 'watching' : 'busy'
  if (b.mic) return b.hearing ? 'hearing' : 'listening'
  return b.asleep ? 'asleep' : 'idle'
}
/** What OpenDive itself does. */
export function spirit(b: Board): Mood {
  switch (phase(b)) {
    case 'stuck': return 'sad'
    case 'asking': return 'waiting'
    case 'working': return b.you ? 'waiting' : 'working'
    case 'listening': return b.speaking ? 'speaking' : 'listening'
    default: return b.speaking ? 'speaking' : b.status === 'error' ? 'sad' : b.asleep ? 'asleep' : 'rest'
  }
}
/** Stands in the empty text field. */
export const hint = (b: Board) => (working(b) ? 'Change direction…' : b.me.who ? `Hi ${b.me.who}, what should I do?` : 'What should I do?')
/** The one line under the logo. */
export function headline(b: Board): string {
  const n = missing(b).length
  switch (phase(b)) {
    case 'starting': return 'Starting…'
    case 'stuck': return 'Could not start'
    case 'setup': return n === 1 ? 'One step to go' : `${n} steps to go`
    case 'asking': return b.review ? 'Is this right?' : 'Needs your answer'
    case 'working': return b.heard ? 'Got it' : b.you ? 'Waiting for you…' : b.doing || 'Thinking…'
    case 'listening': return b.heard ? 'Got it' : 'Listening'
    default: return hint(b)
  }
}
/** "ctrl+space" as it is written on Windows: Ctrl+Space */
export const pretty = (shortcut: string) => shortcut.split('+').map(k => k[0].toUpperCase() + k.slice(1)).join('+')
