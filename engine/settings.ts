import { randomBytes } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isAgent, type AgentId } from './accounts.ts'
import { DATA } from './util.ts'

export type Access = 'none' | 'screen' | 'full'
export interface Settings {
  /** none: nothing. screen: asks before terminals, settings and code apps. full: does not ask. */
  access: Access
  /** Whose AI does the work. */
  agent: AgentId
  /** fast answers quickly, smart thinks longer. */
  model: 'fast' | 'smart'
  /** How fast the mouse moves and text is typed. */
  speed: 'deliberate' | 'balanced' | 'fast'
  instructions: string
  shortcut: string
  /** A second listener reads what you say as well, on a Mac. */
  ears: boolean
  /** Makes the mark that shows the model which words are really from the user. */
  secret: string
  /** Apps that can run commands and that you have allowed for good, with limited access. */
  apps: string[]
}
const file = join(DATA, 'settings.json')
const read = (): Partial<Settings> => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return {} } }
export const settings: Settings = { access: 'none', agent: 'claude', model: 'fast', speed: 'balanced', instructions: '', shortcut: 'ctrl+space', ears: true, secret: randomBytes(16).toString('hex'), apps: [], ...read() }
if (!isAgent(settings.agent)) settings.agent = 'claude'
if (!Array.isArray(settings.apps)) settings.apps = []
// Earlier versions kept a task here while the app was restarted.
delete (settings as { waiting?: unknown }).waiting
export function save(change: Partial<Settings> = {}) {
  Object.assign(settings, change)
  const text = JSON.stringify(settings, null, 2)
  writeFileSync(`${file}.new`, text, { mode: 0o600 })
  // On Windows a virus scanner may be reading the old one at this moment.
  try { renameSync(`${file}.new`, file) } catch { writeFileSync(file, text, { mode: 0o600 }) }
}
save()
