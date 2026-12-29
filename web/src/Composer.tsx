import { AudioLines, FileText, Mic, Paperclip, SendHorizontal, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, type Added } from './api'
import { useApp } from './ui'
import { record } from './voice'

export function Composer({ onSend, onVoice, onText, sendLabel, busy, onStop, placeholder, language, autoFocus, chat, big }: { onSend: (t: string, file?: Added) => void; /** Finds or starts the chat a file belongs to. Without it, files can’t be added. */ chat?: () => Promise<string>; onVoice?: () => void; onText?: (t: string) => void; sendLabel?: string; busy?: boolean; onStop?: () => void; placeholder: string; language: string; autoFocus?: boolean; /** A taller box for writing longer requirements. */ big?: boolean }) {
  const { toast } = useApp()
  const [text, setText] = useState(''), [rec, setRec] = useState<{ stop: () => void } | null>(null), [hearing, setHearing] = useState(false), [file, setFile] = useState<Added | null>(null), [reading, setReading] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { const t = ref.current; if (t) { t.style.blockSize = 'auto'; t.style.blockSize = Math.min(t.scrollHeight, big ? 340 : 180) + 'px' } }, [text])
  useEffect(() => onText?.(text), [text])
  const send = () => { const t = text.trim(); if (!t && !file || busy || reading) return; setText(''); setFile(null); onSend(t || 'Read this file and explain what matters in simple words.', file ?? undefined) }
  const add = async (f?: File) => {
    if (pick.current) pick.current.value = ''
    if (!f || !chat) return
    if (f.size > 5_000_000) return toast('That file is too big. Files can be up to 5 MB.', 'error')
    setReading(f.name)
    try { const d = new FormData(); d.append('file', f); setFile(await api<Added>('POST', `/conversations/${await chat()}/files`, d)); ref.current?.focus() } catch (e) { toast((e as Error).message, 'error') } finally { setReading('') }
  }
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
    <form onSubmit={e => { e.preventDefault(); send() }} className="flex flex-wrap items-end gap-1 border-3 border-line-strong bg-raised p-1.5 shadow-pixel focus-within:border-booth">
      {(file || reading) && <div role="status" className="flex w-full items-center gap-2 border-2 border-line bg-paper pl-3"><FileText className="size-5 shrink-0" aria-hidden /><span className="min-w-0 flex-1 truncate py-2">{reading ? `Reading ${reading}` : file!.name}{file?.cut && <span className="text-muted"> (long file, only the first part is used)</span>}</span>{file && <button type="button" className="btn-icon" aria-label={`Remove ${file.name}`} onClick={() => setFile(null)}><X className="size-4" /></button>}</div>}
      <label htmlFor="ask" className="sr-only">{placeholder}</label>
      <textarea id="ask" ref={ref} rows={1} value={text} autoFocus={autoFocus} maxLength={8000} onChange={e => setText(e.target.value)} placeholder={rec ? 'Listening. Tap the square when done' : hearing ? 'Writing down what you said' : placeholder}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} className={`w-0 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 outline-none ${big ? 'min-h-32' : 'min-h-11'}`} />
      {chat && <><input ref={pick} type="file" hidden accept=".pdf,.docx,.txt,.md,.csv" onChange={e => void add(e.target.files?.[0])} /><button type="button" className="btn-icon" disabled={busy || !!reading} onClick={() => pick.current?.click()} aria-label="Add a file" title="Add a PDF, Word or text file"><Paperclip className="size-5" /></button></>}
      <button type="button" className={`btn-icon ${rec ? 'bg-alert text-on-alert hover:bg-alert' : ''}`} onClick={dictate} disabled={hearing} aria-label={rec ? 'Stop dictating' : 'Dictate a message'} title="Dictate">{rec ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}</button>
      {busy ? <button type="button" className="btn-line px-3" onClick={onStop} aria-label="Stop answering"><Square className="size-4 fill-current" /></button>
        : sendLabel ? <button className="btn-booth" disabled={!text.trim()}>{sendLabel}</button>
        : text.trim() || file || !onVoice ? <button className="btn-booth px-3" aria-label="Send" disabled={!!reading}><SendHorizontal className="size-5" /></button>
        : <button type="button" className="btn-booth px-3" onClick={onVoice}><AudioLines className="size-5" aria-hidden />Talk</button>}
    </form>
  )
}
