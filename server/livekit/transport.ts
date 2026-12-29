import { AudioFrame, AudioSource, AudioStream, LocalAudioTrack, type RemoteAudioTrack, type Room, TrackPublishOptions, TrackSource } from '@livekit/rtc-node'
import { log } from '../log.ts'
import type { Transport } from '../voice/session.ts'

/** Sarvam speaks and listens in 16 kHz mono PCM; LiveKit resamples to/from the call's real rate for us. */
export const RATE = 16000
export const AUDIO_CFG = { stt: { encoding: 'linear16' as const, rate: RATE }, tts: { codec: 'linear16' as const, rate: RATE } }

/** Bridges a LiveKit room to a VoiceSession: publishes the agent's voice, feeds the caller's speech in. */
export class LivekitBridge {
  private room: Room
  private source = new AudioSource(RATE, 1)
  private reading = false
  // captureFrame() is async for backpressure: it only resolves once the native queue (1s) has room,
  // which paces us at real time. We must await it, so TTS bursts queue here instead of overflowing the
  // 1-second native buffer and dropping everything past the first ~second. Serialise with one chain.
  private writing: Promise<void> = Promise.resolve()
  // Bumped on every clear()/interrupt so frames already queued for a cancelled reply are skipped.
  private gen = 0
  /** Set by the worker to VoiceSession.played, so listening resumes once a reply finishes playing. */
  played: (id: string) => void = () => {}
  readonly transport: Transport

  constructor(room: Room) {
    this.room = room
    this.transport = {
      audio: b64 => {
        const buf = Buffer.from(b64, 'base64')
        // A Buffer's bytes may not be 2-aligned in memory; copy into a fresh Int16Array.
        const pcm = new Int16Array(buf.length >> 1)
        for (let i = 0; i < pcm.length; i++) pcm[i] = buf.readInt16LE(i * 2)
        const frame = new AudioFrame(pcm, RATE, 1, pcm.length), g = this.gen
        this.writing = this.writing
          .then(() => { if (g === this.gen && !this.source.closed) return this.source.captureFrame(frame) })
          .catch(e => log('warn', 'livekit.capture', { e: String(e).slice(0, 120) }))
      },
      clear: () => { this.gen++; this.source.clearQueue() },
      // Wait for every queued frame to finish capturing, then for playout, before resuming listening.
      mark: id => { const w = this.writing; void w.then(() => this.source.waitForPlayout()).then(() => this.played(id)).catch(() => this.played(id)) },
      close: () => { void this.room.disconnect() },
      event: () => {},
    }
  }

  /** Publish the agent's audio track into the room. */
  async publish() {
    const track = LocalAudioTrack.createAudioTrack('agent-voice', this.source)
    const opts = new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE })
    await this.room.localParticipant!.publishTrack(track, opts)
  }

  /** Pipe a remote caller's audio into the voice session until the track or room ends. */
  listen(track: RemoteAudioTrack, onFrame: (b64: string) => void) {
    if (this.reading) return
    this.reading = true
    const stream = new AudioStream(track, { sampleRate: RATE, numChannels: 1 })
    void (async () => {
      try {
        for await (const frame of stream) onFrame(Buffer.from(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength).toString('base64'))
      } catch (e) { log('warn', 'livekit.listen', { e: String(e).slice(0, 200) }) }
      finally { this.reading = false }
    })()
  }
}
