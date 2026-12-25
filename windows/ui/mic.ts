import { act } from './bridge.ts'

// The microphone. What it hears goes to the part of the app that reads it, on this PC, and is not kept.

let run = 0, open: { stream: MediaStream; context: AudioContext } | null = null
export function stop() { run++; const o = open; open = null; o?.stream.getTracks().forEach(t => { t.onended = null; t.stop() }); void o?.context.close() }
export async function start() {
  stop()
  const mine = run
  try {
    // What the PC itself is playing is taken out, so that a video cannot give instructions. Not every version knows the way for all sounds.
    const want = (echoCancellation: unknown) => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, autoGainControl: true, noiseSuppression: false, echoCancellation } as MediaTrackConstraints })
    const stream = await want({ exact: 'all' }).catch(() => want(true))
    if (mine !== run) return stream.getTracks().forEach(t => t.stop())
    const context = new AudioContext({ sampleRate: 16_000, latencyHint: 'interactive' })
    open = { stream, context }
    await context.audioWorklet.addModule('worklet.js')
    if (mine !== run) return
    const pieces = new AudioWorkletNode(context, 'pieces', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' })
    pieces.port.onmessage = e => { if (mine === run) act('heard', e.data) }
    context.createMediaStreamSource(stream).connect(pieces)
    // Another microphone was plugged in, or this one is gone.
    stream.getAudioTracks()[0].onended = () => { if (mine === run) setTimeout(() => { if (mine === run) void start() }, 400) }
  } catch (e) {
    if (mine !== run) return
    stop()
    const name = e instanceof DOMException ? e.name : ''
    act('heard', name === 'NotAllowedError' ? 'The microphone is off for apps. Turn it on in the settings of Windows: Privacy & security, Microphone.' : name === 'NotFoundError' ? 'No microphone was found.' : `The microphone could not be opened${name ? ` (${name})` : ''}. Another app may be using it.`)
  }
}
