import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { again } from '../engine/ears/again.ts'
import { FINDER, have, NEMOTRON, path, QWEN, SRAVAANI } from '../engine/ears/fetch.ts'
import { finder, open, pace } from '../engine/ears/open.ts'

// How quick the speech models are on this PC, and whether they understand a voice of Windows: node test/windows.ears.ts
// It needs the library of a finished build, and the first model or more of them in the folder that OPENDIVE_MODELS names. With the ones for other languages it also hears three people, see test/voices.
const models = process.env.OPENDIVE_MODELS ?? '', library = join(import.meta.dirname, '../windows/dist/app/node_modules/transcribe-cpp/dist/index.js'), SAYS = 'Open the calendar and show me tomorrow.'
if (!have(models, NEMOTRON) || !existsSync(library)) { console.log('The model or the library is not here.'); process.exit(0) }
let t = performance.now(), wrong = false
const took = () => { const s = ((performance.now() - t) / 1000).toFixed(2); t = performance.now(); return s }
/** What a voice of Windows says, as numbers. */
function voice() {
  const file = join(mkdtempSync(join(tmpdir(), 'opendive-ears-')), 'voice.wav')
  spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono); $s.SetOutputToWaveFile('${file}', $f); $s.Speak('${SAYS}'); $s.Dispose()`], { timeout: 30_000, env: { ...process.env, PSModulePath: undefined } })
  const b = readFileSync(file), at = b.indexOf('data') + 8, quiet = 8000
  return Float32Array.from({ length: ((b.length - at) >> 1) + 2 * quiet }, (_, i) => (i < quiet || at + (i - quiet) * 2 + 1 >= b.length ? 0 : b.readInt16LE(at + (i - quiet) * 2) / 32768))
}
const sound = voice()
for (const [name, model, language] of [['the first', NEMOTRON, 'auto'], ['the second', QWEN, '']] as const) {
  if (!have(models, model)) continue
  took(); const ear = await open(path(models, model), { library: pathToFileURL(library).href, language }); console.log(`${name}: ready after ${took()} s on ${ear.device}, 3 s of sound take ${(await pace(ear, language ? 'en' : '')).toFixed(2)} s`); took()
  for (const names of [[], ['Calendar', 'Inbox', 'New Event', 'Asha']]) { const text = await ear.read(sound, names); console.log(`${name}${names.length ? ', told what is on the screen' : ''}: ${took()} s: ${text}`); if (!/open the calendar and show me tomorrow/i.test(text)) wrong = true }
  if (ear.live && language) { const live = await ear.live(); took(); for (let i = 0; i < sound.length; i += 1600) await live.feed(sound.slice(i, i + 1600)); console.log(`${(sound.length / 16_000).toFixed(1)} s of sound while it is spoken: ${took()} s of work: ${(await live.end()).text}`) }
  ear.close()
}
if (have(models, FINDER) && have(models, SRAVAANI)) {
  const at = pathToFileURL(library).href, first = await open(path(models, NEMOTRON), { library: at }), which = await finder(path(models, FINDER), at), india = await open(path(models, SRAVAANI), { library: at, language: '' }), all = again(first, { which, india, careful: null })
  console.log(`all three for other languages: ready after ${took()} s, the one for India takes ${(await pace(india)).toFixed(2)} s for 3 s of sound`)
  for (const [name, right] of [['german', /der breiteste Fluss der Erde/i], ['marathi', /पाहू शकता/], ['tamil', /விசாரணையின் போது/]] as const) {
    const b = readFileSync(join(import.meta.dirname, `voices/${name}.wav`)), from = b.indexOf('data') + 8, voice = Float32Array.from({ length: (b.length - from) >> 1 }, (_, i) => b.readInt16LE(from + i * 2) / 32768)
    took(); const said = await all(voice, [], first.hear!(voice)); console.log(`${name}: ${took()} s for ${(voice.length / 16_000).toFixed(1)} s of sound: ${said?.text}${said?.other ? `  ||  ${said.other}` : ''}`); if (!right.test(said?.text ?? '')) wrong = true
  }
}
process.exit(wrong ? 1 : 0)
