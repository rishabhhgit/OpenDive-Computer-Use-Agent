// Runs on the thread of the sound card and passes the microphone on in pieces of 40 ms.
declare const registerProcessor: (name: string, c: unknown) => void
declare class AudioWorkletProcessor { readonly port: MessagePort }
registerProcessor('pieces', class extends AudioWorkletProcessor {
  private piece = new Float32Array(640); private at = 0
  process(inputs: Float32Array[][]) {
    const from = inputs[0]?.[0]
    if (!from) return true
    for (let i = 0; i < from.length;) {
      const n = Math.min(from.length - i, this.piece.length - this.at)
      this.piece.set(from.subarray(i, i + n), this.at); this.at += n; i += n
      if (this.at === this.piece.length) { this.port.postMessage(this.piece, [this.piece.buffer]); this.piece = new Float32Array(640); this.at = 0 }
    }
    return true
  }
})
export {}
