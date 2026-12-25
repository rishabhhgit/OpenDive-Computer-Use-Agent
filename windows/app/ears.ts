import type { Board } from '../ui/board.ts'
import type { FromApp } from '../ui/bridge.ts'
import type { Heard } from './panel.ts'

/** Listens. */
export class Ears {
  private tell: (m: FromApp) => void
  constructor(tell: (m: FromApp) => void, _heard: (h: Heard) => void, _urgent: (t: string) => boolean, _open: (t: string) => boolean, _state: (s: Board['speech']) => void) { this.tell = tell }
  start() { this.tell({ ears: 'start' }) }
  stop() { this.tell({ ears: 'stop' }) }
  forget() { this.tell({ ears: 'forget' }) }
  unsent() { return '' }
  talking() { return false }
  expect(_: string[]) {}
  load() {}
  from(_: unknown) {}
}
