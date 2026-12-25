import { finder, open, understand } from './open.ts'

// The second listener on a Mac, in a process of its own: it can be ended to give its memory back, and nothing else stops if it fails.
// It gets the sound of one stretch of speech and answers with what it understood. `foreign`: the first listener does not know this language, so this text is the right one.
const [model, library, small] = process.argv.slice(2), ear = open(model, { library })
const get = (file: string) => ear.then(() => finder(file, library)).catch(e => { console.error('ears:', e); return null })
let which = small ? get(small) : Promise.resolve(null)
ear.then(e => process.send!({ ready: e.device }), e => { console.error('ears:', e); process.exit(1) })
process.on('message', async ({ n, sound, first, small }: { n: number; sound: Uint8Array; first?: string; small?: string }) => {
  if (small) { which = get(small); return }
  const from = new DataView(sound.buffer, sound.byteOffset, sound.byteLength), all = Float32Array.from({ length: sound.byteLength >> 1 }, (_, i) => from.getInt16(i * 2, true) / 32768)
  process.send!({ n, ...await ear.then(async e => understand(e, all, await which, first || 'hi')).catch(e => { console.error('ears:', e); return { text: '', foreign: false } }) })
})
// Nobody needs it any more. An ordinary end would wait for the library, which may be waiting for this program just then, and it would stay behind for ever.
process.on('disconnect', () => process.kill(process.pid, 'SIGKILL'))
