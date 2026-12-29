import { log } from '../log.ts'
import { sayPhones } from '../orchestrator/safety.ts'
import { lang, withVoice } from '../sarvam/languages.ts'
import { SttStream, TtsStream, type TtsCodec } from '../sarvam/speech.ts'

/** What a browser tab or phone line must provide. */
export interface Transport { audio: (b64: string) => void; clear: () => void; mark: (id: string) => void; close: () => void; event?: (e: object) => void }
export interface Turn { signal: AbortSignal; say: (text: string) => void; setLanguage: (id: string) => void }
export interface VoiceOptions {
  transport: Transport; stt: { encoding: 'linear16' | 'mulaw'; rate: 8000 | 16000 }; tts: { codec: TtsCodec; rate: number }
  /** A personal agent's own voice, used in every language. */
  speaker?: () => string | undefined
  language: string; replyLanguage: (text: string, stt?: string) => string
  onUtterance: (text: string, stt: string | undefined, turn: Turn) => Promise<void>
  /** Phone lines have no echo cancellation, so our own voice comes back on the caller's audio and
   *  would trip the barge-in. When set, we stop feeding the caller's audio to the recognizer while
   *  a reply is in flight — half-duplex, so the agent finishes its sentence. Browsers leave this off. */
  echoGuard?: boolean
}
const SENTENCE = /^[\s\S]*?(?:[.!?।](?=\s)|\n)/

/** Full-duplex conversation loop: listen, think, speak, and stop talking when interrupted. */
export class VoiceSession {
  private o: VoiceOptions
  private stt?: SttStream
  private tts?: TtsStream
  private ctrl?: AbortController
  private reply = 0
  private retries = 0
  private endAfter = false
  private markTimer?: NodeJS.Timeout
  /** True from the moment a reply starts until the listener has heard it. */
  private pending = false
  speaking = false
  closed = false
  constructor(o: VoiceOptions) { this.o = o }

  start() { this.listen() }
  private listen() {
    this.stt = new SttStream({
      language: this.o.language, ...this.o.stt,
      onSpeechStart: () => this.o.transport.event?.({ type: 'state', state: 'hearing' }),
      onPartial: t => { this.o.transport.event?.({ type: 'partial', text: t }); if (this.speaking && t.trim().length > 2) this.interrupt() },
      onFinal: (t, l) => { this.retries = 0; void this.handle(t, l) },
      onError: m => {
        if (this.closed) return
        if (this.retries++ < 2) return void setTimeout(() => { if (!this.closed) this.listen() }, 400 * this.retries)
        this.o.transport.event?.({ type: 'error', message: m }); this.close()
      },
    })
  }
  audio(b64: string) { if (this.o.echoGuard && this.pending) return; this.stt?.audio(b64) }

  interrupt() {
    this.ctrl?.abort(); this.tts?.close(); clearTimeout(this.markTimer)
    if (this.speaking) { this.o.transport.clear(); this.o.transport.event?.({ type: 'state', state: 'interrupted' }) }
    this.speaking = false
  }
  private begin(languageId: string) {
    const n = String(++this.reply)
    this.pending = true
    let open = true, buf = ''
    const s = this.tts = new TtsStream({
      language: withVoice(lang(languageId) ?? lang('en')!, this.o.speaker?.()), ...this.o.tts,
      onAudio: b => { if (n !== String(this.reply)) return; if (!this.speaking) { this.speaking = true; this.o.transport.event?.({ type: 'state', state: 'speaking' }) } this.o.transport.audio(b) },
      onDone: () => { if (n !== String(this.reply)) return; this.o.transport.mark(n); this.markTimer = setTimeout(() => this.played(n), 45_000) },
      onError: m => this.o.transport.event?.({ type: 'warning', message: m }),
    })
    return {
      push: (t: string) => { if (!open) return; buf += t; let m; while ((m = buf.match(SENTENCE))) { s.push(sayPhones(m[0])); buf = buf.slice(m[0].length) } },
      finish: () => { if (!open) return; open = false; if (buf.trim()) s.push(sayPhones(buf)); s.finish() },
    }
  }
  /** The caller finished hearing a reply. */
  played(id: string) {
    if (id !== String(this.reply)) return
    clearTimeout(this.markTimer)
    this.speaking = this.pending = false
    if (this.endAfter) return this.close()
    this.o.transport.event?.({ type: 'state', state: 'listening' })
  }
  speak(text: string, languageId: string) { this.interrupt(); const r = this.begin(languageId); r.push(text); r.finish() }
  endAfterReply() { this.endAfter = true; if (!this.pending) this.close(); else setTimeout(() => this.close(), 20_000).unref() }

  private async handle(text: string, stt?: string) {
    if (this.closed || this.endAfter) return
    this.interrupt()
    const ctrl = this.ctrl = new AbortController()
    this.o.transport.event?.({ type: 'user', text }); this.o.transport.event?.({ type: 'state', state: 'thinking' })
    // The speech connection opens now, while the model thinks, to cut the wait before the first word.
    const r = this.begin(this.o.replyLanguage(text, stt))
    try { await this.o.onUtterance(text, stt, { signal: ctrl.signal, say: t => { if (!ctrl.signal.aborted) r.push(t) }, setLanguage: () => {} }) }
    catch (e) { if (!ctrl.signal.aborted) log('error', 'voice.turn', { e: String(e).slice(0, 200) }) }
    if (!ctrl.signal.aborted) r.finish()
  }
  close() {
    if (this.closed) return
    this.closed = true
    this.ctrl?.abort(); this.tts?.close(); this.stt?.close(); clearTimeout(this.markTimer)
    this.o.transport.close()
  }
}
const FILLER: Record<string, string> = { en: 'One moment, let me check. ', hi: 'एक मिनट, मैं देखती हूँ। ', hinglish: 'एक मिनट, मैं check करती हूँ। ', ta: 'ஒரு நிமிடம், பார்க்கிறேன். ', te: 'ఒక్క నిమిషం, చూస్తాను. ', bn: 'এক মিনিট, দেখছি। ', mr: 'एक मिनिट, मी बघते. ', kn: 'ಒಂದು ನಿಮಿಷ, ನೋಡುತ್ತೇನೆ. ', ml: 'ഒരു നിമിഷം, നോക്കട്ടെ. ', gu: 'એક મિનિટ, હું જોઉં છું. ', pa: 'ਇੱਕ ਮਿੰਟ, ਮੈਂ ਵੇਖਦੀ ਹਾਂ। ' }
export const filler = (l: string) => FILLER[l] ?? FILLER.en
