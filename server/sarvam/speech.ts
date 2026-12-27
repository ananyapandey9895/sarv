import WebSocket from 'ws'
import { config } from '../config.ts'
import { errText, log } from '../log.ts'
import { lang, withVoice, type Lang } from './languages.ts'
import { sarvamFail, sarvamHeaders } from './llm.ts'

const wsBase = () => config.sarvam.base.replace(/^http/, 'ws')
export type TtsCodec = 'linear16' | 'mulaw'

/** Realtime transcription over Sarvam's WebSocket, with server-side VAD. */
export class SttStream {
  private ws: WebSocket
  private queue: string[] = []
  private closed = false
  constructor(o: { language: string; encoding: 'linear16' | 'mulaw'; rate: 8000 | 16000; onPartial: (t: string) => void; onFinal: (t: string, language?: string) => void; onSpeechStart: () => void; onError: (m: string) => void }) {
    const l = lang(o.language)
    const p = new URLSearchParams({ language_code: l?.code ?? 'auto', model: config.sarvam.sttModel, mode: o.language === 'hinglish' ? 'codemix' : 'transcribe', stream_type: 'fast', encoding: o.encoding, sample_rate: String(o.rate), silence_duration_ms: '600' })
    this.ws = new WebSocket(`${wsBase()}/speech-to-text-realtime/ws?${p}`, { headers: sarvamHeaders(false) })
    this.ws.on('open', () => { for (const m of this.queue) this.ws.send(m); this.queue = [] })
    this.ws.on('message', raw => {
      const m = JSON.parse(raw.toString())
      if (m.event === 'transcript.partial' && m.text?.trim()) o.onPartial(m.text)
      else if (m.event === 'transcript.final' && m.text?.trim()) o.onFinal(m.text.trim(), m.language)
      else if (m.event === 'vad.speech_start') o.onSpeechStart()
      else if (m.event === 'error') { log('warn', 'stt.error', { code: m.code }); if (m.is_fatal) o.onError('Speech recognition stopped.') }
    })
    this.ws.on('error', e => { log('warn', 'stt.ws', { e: errText(e) }); if (!this.closed) o.onError('Could not reach speech recognition.') })
    this.ws.on('close', code => { if (!this.closed && code !== 1000) o.onError(`Speech recognition disconnected (${code}).`); this.closed = true })
  }
  audio(b64: string) {
    if (this.closed) return
    const m = JSON.stringify({ event: 'audio_input', audio: b64 })
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(m)
    else if (this.queue.length < 500) this.queue.push(m)
  }
  close() {
    if (this.closed) return
    this.closed = true
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send('{"event":"end"}')
    this.ws.close()
  }
}

/** One spoken reply. Closing it is how a reply is cancelled, because the API has no cancel message. */
export class TtsStream {
  private ws: WebSocket
  private queue: string[] = []
  private closed = false
  private sent = false
  private finishing = false
  private onDone: () => void
  constructor(o: { language: Lang; codec: TtsCodec; rate: number; onAudio: (b64: string) => void; onDone: () => void; onError: (m: string) => void }) {
    this.onDone = o.onDone
    this.ws = new WebSocket(`${wsBase()}/text-to-speech/ws?${new URLSearchParams({ model: o.language.tts.model, send_completion_event: 'true' })}`, { headers: sarvamHeaders(false) })
    this.send({ type: 'config', data: { language_code: o.language.code, speaker: o.language.tts.speaker, speech_sample_rate: String(o.rate), output_audio_codec: o.codec, min_buffer_size: 30, max_chunk_length: 150 } })
    this.ws.on('open', () => { for (const m of this.queue) this.ws.send(m); this.queue = [] })
    this.ws.on('message', raw => {
      if (this.closed) return
      const m = JSON.parse(raw.toString())
      if (m.type === 'audio') o.onAudio(m.data.audio)
      else if (m.type === 'event' && m.data?.event_type === 'final' && this.finishing) this.end()
      else if (m.type === 'error') { log('warn', 'tts.error', { code: m.data?.code, m: String(m.data?.message).slice(0, 200) }); o.onError('Speech playback failed.'); this.end() }
    })
    this.ws.on('error', e => { log('warn', 'tts.ws', { e: errText(e) }); if (!this.closed) { o.onError('Could not reach speech playback.'); this.end() } })
    this.ws.on('close', () => { if (!this.closed) this.end() })
  }
  private send(m: object) { const s = JSON.stringify(m); this.ws.readyState === WebSocket.OPEN ? this.ws.send(s) : this.queue.push(s) }
  private end() { if (this.closed) return; this.close(); this.onDone() }
  push(text: string) { const t = speakable(text); if (t && !this.closed) { this.sent = true; for (let i = 0; i < t.length; i += 2000) this.send({ type: 'text', data: { text: t.slice(i, i + 2000) } }) } }
  finish() { if (this.closed) return; this.finishing = true; this.sent ? this.send({ type: 'flush' }) : this.end() }
  close() { this.closed = true; try { this.ws.close() } catch {} }
}

/** Removes markdown and links so they aren't read aloud. */
export const speakable = (t: string) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/[*_#`>|]+/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/[ \t]+/g, ' ')

export async function tts(text: string, languageId: string, speaker?: string | null): Promise<Buffer> {
  const l = withVoice(lang(languageId) ?? lang('en')!, speaker)
  const r = await fetch(`${config.sarvam.base}/text-to-speech/stream`, {
    method: 'POST', headers: sarvamHeaders(), signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({ text: speakable(text).slice(0, 3000), language_code: l.code, speaker: l.tts.speaker, model: l.tts.model, output_audio_codec: 'mp3' }),
  })
  if (!r.ok) await sarvamFail(r)
  return Buffer.from(await r.arrayBuffer())
}
/** Short clips only: the REST endpoint accepts up to 30 seconds. */
export async function transcribe(audio: Buffer, mime: string, languageId = 'auto') {
  const f = new FormData()
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : mime.includes('wav') ? 'wav' : mime.includes('mpeg') ? 'mp3' : 'webm'
  f.append('file', new Blob([new Uint8Array(audio)], { type: mime.split(';')[0] }), `clip.${ext}`)
  f.append('model', config.sarvam.sttModel)
  f.append('mode', languageId === 'hinglish' ? 'codemix' : 'transcribe')
  f.append('language_code', lang(languageId)?.code ?? 'unknown')
  const r = await fetch(`${config.sarvam.base}/speech-to-text`, { method: 'POST', headers: sarvamHeaders(false), body: f, signal: AbortSignal.timeout(45_000) })
  if (!r.ok) await sarvamFail(r)
  const j = await r.json() as { transcript: string; language_code?: string }
  return { text: j.transcript, language: lang(j.language_code)?.id }
}
export async function translate(text: string, to: string) {
  const target = lang(to) ?? lang('en')!
  const parts = text.match(/[\s\S]{1,900}(?:\s|$)|[\s\S]{1,900}/g) ?? []
  const out: string[] = []
  for (const input of parts) {
    const r = await fetch(`${config.sarvam.base}/translate`, { method: 'POST', headers: sarvamHeaders(), signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({ input, source_language_code: 'auto', target_language_code: target.code, model: 'mayura:v1', mode: to === 'hinglish' ? 'code-mixed' : 'modern-colloquial' }) })
    if (!r.ok) await sarvamFail(r)
    out.push(((await r.json()) as { translated_text: string }).translated_text)
  }
  return out.join(' ')
}
