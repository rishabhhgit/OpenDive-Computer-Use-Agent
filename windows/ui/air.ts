import { type Life } from './pet.ts'
import { JOBS, type Job, type Spirit } from './spirit.ts'

// What the logo and the pet notice: what the agent is doing, that you were kind or stopped it, and what is going on around them. Nothing of it leaves the PC. As in native/App.swift on the Mac.

interface Power extends EventTarget { level: number; charging: boolean }

/** Keeps the two up to date. What the app says about them goes to the function that this returns. */
export function senses(spirit: Spirit, life: Life): (play: string, text?: string) => void {
  let power: Power | null = null
  const breathe = () => {
    const hour = new Date().getHours()
    spirit.air = life.air = { late: hour >= 23 || hour < 5, tired: !!power && !power.charging && power.level <= 0.12, offline: !navigator.onLine }
  }
  const battery = (navigator as unknown as { getBattery?(): Promise<Power> }).getBattery
  void battery?.call(navigator).then(p => {
    power = p; breathe(); p.addEventListener('levelchange', breathe)
    p.addEventListener('chargingchange', () => { breathe(); if (p.charging) { spirit.hop(); life.play('jump') } else life.play('look') })
  }).catch(() => {})
  addEventListener('online', breathe); addEventListener('offline', breathe); setInterval(breathe, 60_000); breathe()
  return (play, text) => {
    if (play === 'job' && JOBS.includes(text as Job)) { spirit.at(text as Job); life.at(text as Job) }
    if (play === 'loved') { spirit.love(); life.love() }
    if (play === 'gasp') { spirit.gasp(); life.gasp() }
  }
}
