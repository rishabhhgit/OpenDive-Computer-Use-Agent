import type { Board } from './board.ts'

/** What the app and its pages tell each other. */
export type FromApp =
  | { board: Partial<Board> }
  /** The part of the screen this page covers, and in it the free area without the taskbar. */
  | { place: { work: [x: number, y: number, w: number, h: number]; spot: [number, number] | null; /** The agent works on this screen, so it is drawn on here. */ ink: boolean } }
  | { pointer: [number, number] | null }
  | { play: string; x?: number; y?: number; level?: number; text?: string }
  /** To the part of the page that listens. */
  | { ears: 'start' | 'stop' | 'forget'; port?: number }
export interface Bridge {
  /** Something was pressed or typed. */
  send(what: string, value?: unknown): void
  on(f: (m: FromApp) => void): void
}
export const bridge = (window as unknown as { opendive: Bridge }).opendive
export const act = (what: string, value: unknown = '') => bridge.send(what, value)
