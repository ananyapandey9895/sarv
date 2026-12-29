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
        void this.source.captureFrame(new AudioFrame(pcm, RATE, 1, pcm.length))
      },
      clear: () => this.source.clearQueue(),
      mark: id => { void this.source.waitForPlayout().then(() => this.played(id)) },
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
