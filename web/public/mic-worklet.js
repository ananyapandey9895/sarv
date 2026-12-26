// Converts microphone audio to 16 kHz 16-bit mono in 100 ms frames.
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(1600); this.i = 0; this.peak = 0 }
  process([input]) {
    const ch = input[0]
    if (!ch) return true
    for (const s of ch) {
      this.sum += s; this.n++; this.pos++; this.peak = Math.max(this.peak, Math.abs(s))
      if (this.pos >= this.step) {
        this.pos -= this.step
        const v = Math.max(-1, Math.min(1, this.sum / this.n)); this.sum = 0; this.n = 0
        this.out[this.i++] = v < 0 ? v * 32768 : v * 32767
        if (this.i === 1600) { const b = this.out.buffer; this.port.postMessage({ pcm: b, level: this.peak }, [b]); this.out = new Int16Array(1600); this.i = 0; this.peak = 0 }
      }
    }
    return true
  }
}
registerProcessor('mic', Mic)
