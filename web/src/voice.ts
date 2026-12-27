export type VoiceState = 'connecting' | 'listening' | 'hearing' | 'thinking' | 'speaking' | 'interrupted' | 'ended'
interface Handlers { onState: (s: VoiceState) => void; onEvent: (e: any) => void; onLevel: (n: number) => void; onError: (m: string) => void; onEnd: () => void }

/** Live voice in the browser: streams the microphone up and plays speech as it arrives. */
export class BrowserVoice {
  private ws!: WebSocket
  private ctx!: AudioContext
  private media?: MediaStream
  private playing = new Set<AudioBufferSourceNode>()
  private next = 0
  private odd: Uint8Array | null = null
  private ended = false
  private timer?: ReturnType<typeof setTimeout>
  muted = false
  private h: Handlers
  constructor(h: Handlers) { this.h = h }

  async start(conversation: string) {
    this.h.onState('connecting')
    this.timer = setTimeout(() => { this.h.onError('Voice took too long to connect. Please tap Talk again.'); this.stop() }, 12_000)
    this.ctx = new AudioContext()
    void this.ctx.resume() // Some devices only settle this once audio is flowing.
    try { this.media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }) }
    catch { this.stop(); throw new Error('Your agent can’t hear you. Allow the microphone in your browser settings, then try again.') }
    if (this.ended) return this.release()
    await this.ctx.audioWorklet.addModule('/mic-worklet.js')
    this.ws = new WebSocket(`${location.origin.replace('http', 'ws')}/ws/voice?conversation=${conversation}`)
    this.ws.binaryType = 'arraybuffer'
    this.ws.onmessage = e => typeof e.data === 'string' ? this.message(JSON.parse(e.data)) : this.play(new Uint8Array(e.data))
    this.ws.onclose = () => this.stop()
    this.ws.onerror = () => this.h.onError('The voice connection dropped.')
    const mic = new AudioWorkletNode(this.ctx, 'mic')
    mic.port.onmessage = e => { this.h.onLevel(this.muted ? 0 : e.data.level); if (this.ws.readyState === 1) this.ws.send(this.muted ? new ArrayBuffer(e.data.pcm.byteLength) : e.data.pcm) }
    this.ctx.createMediaStreamSource(this.media).connect(mic)
  }
  private message(m: any) {
    if (m.type === 'state') { clearTimeout(this.timer); this.h.onState(m.state) }
    else if (m.type === 'clear') this.silence()
    else if (m.type === 'mark') setTimeout(() => this.send({ type: 'played', id: m.id }), Math.max(0, (this.next - this.ctx.currentTime) * 1000))
    else if (m.type === 'error') this.h.onError(m.message)
    else this.h.onEvent(m)
  }
  private play(bytes: Uint8Array) {
    if (this.odd) { const j = new Uint8Array(this.odd.length + bytes.length); j.set(this.odd); j.set(bytes, this.odd.length); bytes = j; this.odd = null }
    if (bytes.length % 2) { this.odd = bytes.slice(-1); bytes = bytes.slice(0, -1) }
    if (!bytes.length) return
    const pcm = new Int16Array(bytes.slice().buffer), b = this.ctx.createBuffer(1, pcm.length, 24000), ch = b.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768
    const s = this.ctx.createBufferSource()
    s.buffer = b; s.connect(this.ctx.destination)
    this.next = Math.max(this.next, this.ctx.currentTime + 0.05)
    s.start(this.next); this.next += b.duration
    this.playing.add(s); s.onended = () => this.playing.delete(s)
  }
  private silence() { for (const s of this.playing) try { s.stop() } catch {} ; this.playing.clear(); this.next = 0; this.odd = null }
  private send(o: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)) }
  interrupt() { this.silence(); this.send({ type: 'interrupt' }); this.h.onState('listening') }
  private release() { this.silence(); this.media?.getTracks().forEach(t => t.stop()); if (this.ctx.state !== 'closed') void this.ctx.close() }
  stop() { if (this.ended) return; this.ended = true; clearTimeout(this.timer); this.send({ type: 'stop' }); this.ws?.close(); this.release(); this.h.onState('ended'); this.h.onEnd() }
}

/** Records one short clip for dictation. Resolves when stopped. */
export async function record(maxMs = 28_000) {
  const media = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => { throw new Error('Allow the microphone in your browser settings to dictate.') })
  const rec = new MediaRecorder(media), parts: Blob[] = []
  rec.ondataavailable = e => parts.push(e.data)
  const blob = new Promise<Blob>(res => { rec.onstop = () => { media.getTracks().forEach(t => t.stop()); res(new Blob(parts, { type: rec.mimeType })) } })
  rec.start()
  const t = setTimeout(() => rec.state !== 'inactive' && rec.stop(), maxMs)
  return { blob, stop: () => { clearTimeout(t); if (rec.state !== 'inactive') rec.stop() } }
}
