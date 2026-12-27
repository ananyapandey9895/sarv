import { AudioLines, Mic, SendHorizontal, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useApp } from './ui'
import { record } from './voice'

export function Composer({ onSend, onVoice, onText, sendLabel, busy, onStop, placeholder, language, autoFocus }: { onSend: (t: string) => void; onVoice?: () => void; onText?: (t: string) => void; sendLabel?: string; busy?: boolean; onStop?: () => void; placeholder: string; language: string; autoFocus?: boolean }) {
  const { toast } = useApp()
  const [text, setText] = useState(''), [rec, setRec] = useState<{ stop: () => void } | null>(null), [hearing, setHearing] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { const t = ref.current; if (t) { t.style.blockSize = 'auto'; t.style.blockSize = Math.min(t.scrollHeight, 180) + 'px' } }, [text])
  useEffect(() => onText?.(text), [text])
  const send = () => { const t = text.trim(); if (!t || busy) return; setText(''); onSend(t) }
  const dictate = async () => {
    if (rec) return rec.stop()
    try {
      const r = await record(); setRec(r)
      const blob = await r.blob; setRec(null); setHearing(true)
      const f = new FormData(); f.append('file', blob, 'clip')
      const { text: heard } = await api('POST', `/stt?language=${language}`, f)
      if (heard) setText(t => (t ? t + ' ' : '') + heard); else toast('Nothing was heard. Try again a little closer to the mic.')
      ref.current?.focus()
    } catch (e) { toast((e as Error).message, 'error'); setRec(null) } finally { setHearing(false) }
  }
  return (
    <form onSubmit={e => { e.preventDefault(); send() }} className="flex items-end gap-1 rounded-[28px] border border-line-strong bg-raised p-1.5 focus-within:border-booth">
      <label htmlFor="ask" className="sr-only">{placeholder}</label>
      <textarea id="ask" ref={ref} rows={1} value={text} autoFocus={autoFocus} maxLength={8000} onChange={e => setText(e.target.value)} placeholder={rec ? 'Listening. Tap the square when done' : hearing ? 'Writing down what you said' : placeholder}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} className="min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 outline-none" />
      <button type="button" className={`btn-icon ${rec ? 'bg-alert text-on-alert hover:bg-alert' : ''}`} onClick={dictate} disabled={hearing} aria-label={rec ? 'Stop dictating' : 'Dictate a message'} title="Dictate">{rec ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}</button>
      {busy ? <button type="button" className="btn-line px-3" onClick={onStop} aria-label="Stop answering"><Square className="size-4 fill-current" /></button>
        : sendLabel ? <button className="btn-booth" disabled={!text.trim()}>{sendLabel}</button>
        : text.trim() || !onVoice ? <button className="btn-booth px-3" aria-label="Send"><SendHorizontal className="size-5" /></button>
        : <button type="button" className="btn-booth px-3" onClick={onVoice}><AudioLines className="size-5" aria-hidden />Talk</button>}
    </form>
  )
}
