import { open } from './nemotron.ts'

// The second listener on a Mac, in a process of its own: it can be ended to give its memory back, and nothing else stops if it fails.
// It gets the sound of one stretch of speech and answers with what it understood.
const [model, library] = process.argv.slice(2), ear = open(model, 'auto', library)
ear.then(e => process.send!({ ready: e.device }), e => { console.error('ears:', e); process.exit(1) })
process.on('message', async ({ n, sound }: { n: number; sound: Uint8Array }) => {
  const from = new DataView(sound.buffer, sound.byteOffset, sound.byteLength), all = Float32Array.from({ length: sound.byteLength >> 1 }, (_, i) => from.getInt16(i * 2, true) / 32768)
  process.send!({ n, text: await ear.then(e => e.read(all)).catch(e => { console.error('ears:', e); return '' }) })
})
process.on('disconnect', () => process.exit(0))
