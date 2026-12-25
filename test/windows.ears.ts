import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { have, NEMOTRON, path } from '../engine/ears/fetch.ts'
import { open } from '../engine/ears/open.ts'

// How quick the speech model is on this PC: node test/windows.ears.ts. It needs the model in the folder that OPENDIVE_MODELS names, and the library of a finished build.
const models = process.env.OPENDIVE_MODELS ?? '', library = join(import.meta.dirname, '../windows/dist/app/node_modules/transcribe-cpp/dist/index.js')
if (!have(models, NEMOTRON) || !existsSync(library)) { console.log('The model or the library is not here.'); process.exit(0) }
let t = performance.now()
const took = () => { const s = ((performance.now() - t) / 1000).toFixed(2); t = performance.now(); return s }
const ear = await open(path(models, NEMOTRON), { library: pathToFileURL(library).href })
console.log(`ready after ${took()} s on ${ear.device}`)
for (const seconds of [2, 4, 8]) { const sound = Float32Array.from({ length: 16_000 * seconds }, (_, i) => Math.sin(i * 0.06) * Math.sin(i * 0.0011) * 0.2); took(); await ear.read(sound, [], 'en'); console.log(`${seconds} s of sound: ${took()} s`) }
const live = await ear.live!()
took(); for (let i = 0; i < 50; i++) await live.feed(new Float32Array(1600)); console.log(`5 s of sound while it is spoken: ${took()} s of work`); await live.end(); ear.close(); process.exit(0)
