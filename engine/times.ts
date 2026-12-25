import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA } from './util.ts'

// How long each part of a task took, in seconds, and nothing else: no words, no names of apps, no pictures. If it feels slow, times.log shows where the time went.

type Part = 'heard' | 'looked' | 'thought' | 'did'
const FILE = join(DATA, 'times.log')
let task: { from: number; since: number; part: Part; all: string[] } | null = null
const seconds = (ms: number) => (ms / 1000).toFixed(2)
function close() { if (!task) return; const now = Date.now(); if (now - task.since > 4) task.all.push(`${task.part} ${seconds(now - task.since)}`); task.since = now }

/** Something was asked for. `after`: how many seconds before that the last sound of it was. */
export function begin(after = 0) { const now = Date.now(), ms = Math.min(20, Math.max(0, after || 0)) * 1000; task = { from: now - ms, since: now - ms, part: 'heard', all: [] } }
/** From here on it does this. */
export function now(part: Part) { if (task && task.part !== part) { close(); task.part = part } }
/** The first sign of an answer: from here on it acts. */
export function wakes() { if (task?.part === 'thought') now('did') }
export function end(how: string) {
  if (!task) return
  close()
  const line = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} ${how}: ${task.all.join(', ')} = ${seconds(Date.now() - task.from)} s\n`
  task = null
  try {
    appendFileSync(FILE, line, { mode: 0o600 })
    if (statSync(FILE).size > 100_000) writeFileSync(FILE, readFileSync(FILE, 'utf8').split('\n').slice(-600).join('\n'), { mode: 0o600 })
  } catch { /* It is only for looking things up. */ }
}
