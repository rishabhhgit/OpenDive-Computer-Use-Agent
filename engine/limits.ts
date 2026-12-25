import { CMD, oneLine, PC, UserError, WIN } from './util.ts'

/** `bundle` is how an app is known: by its identifier on a Mac; on Windows by the name of its program without ".exe", or of its package if it came from the Store. */
export interface Target { app: string; bundle: string; title: string; label?: string; kind?: string }

/** Password managers. They are also cut out of every picture, by the app. */
export const SECRETS = '1password|agilebits|bitwarden|dashlane|lastpass|keepass|keychainaccess|com\\.apple\\.passwords|enpass|nordpass|proton\\.?pass|keepersecurity|keepermac|keeperpassword|roboform|robotaskbaricon|macpass|strongbox'
export const secrets = new RegExp(SECRETS, 'i')
export const TERMINALS = /com\.apple\.terminal|iterm|warp|ghostty|kitty|alacritty|wezterm|hyper|tabby|termius|waveterm|cmux|\.rio$|windowsterminal|canonicalgroup|^(cmd|powershell(_ise)?|pwsh|wt|conhost|openconsole|mintty|git-bash|bash|wsl\w*|ubuntu.*|debian|conemu\w*|cmder|putty|mobaxterm.*|rio)$/i
/** Where pages are opened. */
export const BROWSERS = WIN ? /^(chrome|msedge|brave|firefox|opera|vivaldi|arc|chromium|zen|comet|atlas|duckduckgo)$/i : /^(com\.apple\.safari|com\.google\.chrome|com\.brave\.browser|com\.microsoft\.edgemac|org\.chromium|com\.vivaldi|company\.thebrowser|com\.operasoftware|org\.mozilla|app\.zen|ai\.perplexity|com\.openai\.atlas|com\.duckduckgo|com\.kagi)/i
export const SETTINGS = /systempreferences|systemsettings|immersivecontrolpanel/i
/** Settings pages that decide who may see, control or sign in to this computer. Names in another script cannot be checked, so they count as well. */
const GUARDED = WIN ? /privacy|security|accounts?|sign-?in|your info|other users|family|developer|recovery|activation|remote desktop|[^\x20-\x7e]/i : /privacy|security|accessibility|recording|full disk|input monitoring|developer|automation|app management|filevault|firewall|login|users|password|touch id|lock screen|sharing|profile|device management|[^\x20-\x7e]/i
/** Windows in which the system itself asks for a password or a permission, or protects itself. */
const SYSTEM = /com\.apple\.securityagent|usernotificationcenter|localauthentication|loginwindow|keychain|sechealthui|lockapp|cred(ential|dialog)|accountscontrol|aad\.brokerplugin|^(consent|logonui|useraccountcontrolsettings|smartscreen|securityhealth\w*)$/i
const OWN = /^local\.opendive|^opendive$/
/** Apps that can run commands or scripts themselves. Limited access promises a question before commands, so these still ask. The list can never be complete. */
const CODE = /scripteditor|automator|com\.apple\.shortcuts|vscod|todesktop|windsurf|exafunction|antigravity|dev\.(zed|kiro)|jetbrains|android\.studio|dt\.xcode|panic\.nova|sublimetext|textmate|bbedit|emacs|macvim|vimr|neovide|rstudio|positron|jupyter|raycast|alfred|hammerspoon|keyboardmaestro|bettertouchtool|anthropic|openai|powertoys|powerautomate|autohotkey|^(claude|codex|chatgpt)|^(code( - insiders)?|vscodium|cursor|devenv|sublime_text|notepad\+\+|zed|eclipse|(idea|pycharm|webstorm|clion|goland|phpstorm|rubymine|rustrover|datagrip|rider|studio)(64)?|regedit|mmc|taskmgr|msconfig|wscript|mshta)$/i
export const canRunCommands = (t: Target) => CODE.test(t.bundle) || TERMINALS.test(t.bundle) || SETTINGS.test(t.bundle)

/** What the agent may never control, whatever its access. */
export function refusal(t: Target): string | null {
  if (secrets.test(t.bundle)) return `${t.app} holds passwords, so it is off limits.`
  if (SYSTEM.test(t.bundle) || (SETTINGS.test(t.bundle) && GUARDED.test(t.title))) return `${t.app}${t.title ? ` (${oneLine(t.title, 60)})` : ''} guards this ${PC}, so it is off limits. The user has to do this step.`
  if (OWN.test(t.bundle)) return 'You may not control OpenDive itself.'
  if (!t.bundle) return `It is not clear which app ${t.app} is, so it was left alone.`
  return null
}

/** Buttons that are hard to take back. The user gets a few seconds to say no, even if the agent did not ask for that. */
export const RISKY = /\b(send|delete|erase|pay|buy|purchase|place (your )?order|order now|check ?out|post|publish|tweet|transfer|unsubscribe|empty (the )?(trash|(recycle )?bin)|end task|shut ?down|restart|log ?out|sign ?out|force quit|terminate( processes)?)\b|भेज|हटा|मिटा|भुगतान|खरीद/iu

/** Links and rows of a list are often titles, such as "Post Malone, live". Only a short one that begins like a button counts. */
export const risky = (t: Target) => {
  const label = (t.label ?? '').trim()
  return RISKY.test(label) && (!/^(link|cell|row)$/.test(t.kind ?? '') || (label.split(/\s+/).length < 4 && label.search(RISKY) === 0))
}
/** In these apps Return sends what was typed. */
const CHATS = /whatsapp|mobilesms|ichat|telegram|slack|discord|signal|microsoft\.teams|ms-?teams|^teams$|messenger|line\.mac|^line$|wechat|weixin|xinwei|viber|skype|beeper/i
const WEB = /safari|chrom|brave|firefox|edgemac|msedge|thebrowser|^arc$|opera|vivaldi|zen/i
export const isChat = (t: Target) => CHATS.test(t.bundle) || (WEB.test(t.bundle) && /\b(whatsapp|messenger|telegram|discord|slack)\b/i.test(t.title))

const NAMES: Record<string, string> = WIN
  ? { command: 'ctrl', cmd: 'ctrl', control: 'ctrl', option: 'alt', windows: 'win', meta: 'win', super: 'win', enter: 'return', del: 'delete', forwarddelete: 'delete', esc: 'escape' }
  : { command: 'cmd', control: 'ctrl', alt: 'option', enter: 'return', backspace: 'delete', esc: 'escape' }
export const MODIFIERS = WIN ? ['ctrl', 'alt', 'shift', 'win'] : ['ctrl', 'option', 'shift', 'cmd']
/** One way to write every shortcut, so no check can be passed by writing it differently. */
export function keys(text: string): string {
  const all = text.toLowerCase().replace(/\s/g, '').split('+').filter(Boolean).map(k => NAMES[k] ?? k), main = all.filter(k => !MODIFIERS.includes(k))
  if (main.length !== 1) throw new UserError(`Give one key, with modifiers if needed, such as "return" or "${CMD}+s".`)
  return [...MODIFIERS.filter(m => all.includes(m)), main[0]].join('+')
}
export const modifiers = (text: string) => {
  const all = text.toLowerCase().replace(/\s/g, '').split('+').filter(Boolean).map(k => NAMES[k] ?? k)
  if (all.some(k => k === 'win' || !MODIFIERS.includes(k))) throw new UserError(`Hold can be ${WIN ? 'ctrl, shift or alt' : 'cmd, shift, option or ctrl'}.`)
  return MODIFIERS.filter(m => all.includes(m)).join('+')
}
/** These leave the app or lock the user out. */
export const leaves = (k: string) => WIN
  ? /^(alt\+(shift\+)?(tab|escape|space)|ctrl\+(shift\+)?escape|ctrl\+alt\+(shift\+)?(tab|delete))$/.test(k) || (k.includes('win+') && !/^win\+(left|right|up|down)$/.test(k))
  : (k.includes('cmd+') && /\+(space|tab|escape)$|\+.*\+q$/.test(k)) || (k.includes('option+') && k.endsWith('+space'))
/** What to ask before a key that can send, run or delete something. */
export function doubt(k: string, t: Target): string {
  const hard = WIN
    ? /^ctrl\+(.+\+)?return$|^(ctrl\+)?shift\+delete$/.test(k) || (k === 'alt+s' && /outlook|^olk$|communicationsapps/i.test(t.bundle)) || (t.bundle === 'explorer' && /^delete$|^ctrl\+d$|^alt\+f4$/.test(k))
    : (k.includes('cmd+') && /\+(return|delete|forwarddelete)$/.test(k)) || (k === 'shift+cmd+d' && /mail/i.test(t.bundle))
  if (hard) return `Press ${k}? It can send or delete things.`
  if (TERMINALS.test(t.bundle) && /return$|^ctrl\+[jm]$/.test(k)) return `Run what is typed in ${t.app}?`
  return k === 'return' && isChat(t) ? `Press Return in ${t.app}? It can send a message.` : ''
}
