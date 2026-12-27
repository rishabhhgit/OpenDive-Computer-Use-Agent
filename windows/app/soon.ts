/** Whether the pointer is on something of OpenDive, or will be in a moment. The page knows it exactly, but its answer takes a while on a busy PC, and a quick click would go to the app behind meanwhile. */
export type Box = [left: number, top: number, right: number, bottom: number]
export interface Way { x: number; y: number; at: number }
/** So far ahead it looks, in milliseconds, and never further than so many points. */
const AHEAD = 70, FAR = 90

export function soon(parts: Box[], was: Way | null, now: Way): boolean {
  const on = (x: number, y: number) => parts.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b)
  if (on(now.x, now.y)) return true
  const ms = was ? now.at - was.at : 0
  // One that stands still, or comes back after a while, is not on its way anywhere.
  if (!was || ms > 200 || (was.x === now.x && was.y === now.y)) return false
  const k = AHEAD / Math.max(ms, 8), dx = (now.x - was.x) * k, dy = (now.y - was.y) * k, less = Math.min(1, FAR / Math.hypot(dx, dy))
  for (let i = 1; i <= 6; i++) if (on(now.x + (dx * less * i) / 6, now.y + (dy * less * i) / 6)) return true
  return false
}
