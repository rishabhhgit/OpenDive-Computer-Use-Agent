import type { Board } from '../ui/board.ts'

/** Where a newer version for Windows can be downloaded. The app only looks which one is the newest. Getting and starting it is up to you, in your browser. */
const REPO = 'rishabhhgit/OpenDive-Computer-Use-Agent'
export const DOWNLOAD = `https://github.com/${REPO}/releases/latest`
export const newer = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0

/** Asks GitHub for the newest version that has an installer for Windows of its own. While that is still being tested, the one before stands in for it, and its label says so. Nothing about you or your PC is sent with that. */
export async function look(own: string, get: typeof fetch = fetch): Promise<Board['update']> {
  try {
    const r = await get(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'OpenDive' }, signal: AbortSignal.timeout(20_000) })
    if (r.status === 404) return { state: 'current', version: '', text: '' }
    if (!r.ok) throw new Error(String(r.status))
    const o = (await r.json()) as { tag_name?: string; assets?: { name?: string; label?: string | null }[] }, version = /^v(\d+\.\d+\.\d+)$/.exec(o.tag_name ?? '')?.[1]
    return version && newer(version, own) && o.assets?.some(a => /^OpenDive-Setup.*\.exe$/.test(a.name ?? '') && !/until/.test(a.label ?? '')) ? { state: 'ready', version, text: '' } : { state: 'current', version: '', text: '' }
  } catch { return { state: 'error', version: '', text: 'There is no connection to the updates. Try again later.' } }
}
