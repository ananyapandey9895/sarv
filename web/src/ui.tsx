import { X } from 'lucide-react'
import { createContext, Fragment, useContext, useEffect, useRef, type ReactNode } from 'react'
import { api, type Agent, type Call, type Loc, type Status, type User } from './api'
import { pending } from './Chat'

export interface App {
  status: Status; user: User; setUser: (u: User) => void; language: string; setLanguage: (l: string) => void
  location: Loc | null; setLocation: (l: Loc | null) => void; go: (path: string) => void; toast: (t: string, tone?: 'info' | 'error') => void
  calls: Record<string, Call>; onEvent: (f: (e: any) => void) => () => void; agent: (id?: string | null) => Agent | undefined; refreshList: () => void
  /** Agents this person made, then shared ones they have used. */
  agents: Agent[]; refreshAgents: () => Promise<void>
}
export const Ctx = createContext<App>(null!)
export const useApp = () => useContext(Ctx)
/** Starts a new chat, optionally with a first message, voice or a phone call. */
export function useOpen() {
  const app = useApp()
  return async (agent: string, p: Omit<typeof pending, 'id'> = {}, into?: string) => {
    try {
      const c = into ? { id: into } : await api('POST', '/conversations', { agent, language: app.language })
      if (app.location) await api('PATCH', `/conversations/${c.id}`, { location: { lat: app.location.lat, lon: app.location.lon } })
      Object.assign(pending, { text: undefined, file: undefined, voice: undefined, call: undefined }, p, { id: c.id }); app.go('/c/' + c.id)
    } catch (e) { app.toast((e as Error).message, 'error') }
  }
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) ref.current?.close() }} aria-label={title}
      className="m-auto w-[min(28rem,calc(100%-2rem))] panel p-0 text-ink backdrop:bg-black/70">
      <div className="p-5">
        <div className="mb-3 flex items-start justify-between gap-3"><h2 className="pt-2 text-xl font-bold">{title}</h2><button className="btn-icon -mt-1 -mr-2" aria-label="Close" onClick={() => ref.current?.close()}><X className="size-5" /></button></div>
        {children}
      </div>
    </dialog>
  )
}

const inline = (t: string): ReactNode[] => t.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)]+)/g).map((p, i) => {
  const link = p.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
  if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer noopener" className="text-link underline">{link[1]}</a>
  if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="break-all text-link underline">{p}</a>
  if (/^\*\*.+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>
  if (/^`.+`$/.test(p)) return <code key={i} className="bg-sunk px-1 font-mono text-[0.9em]">{p.slice(1, -1)}</code>
  return <Fragment key={i}>{p}</Fragment>
})
/** Renders a small, safe subset of markdown as React elements. No HTML is ever injected. */
export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length;) {
    const l = lines[i]
    if (/^\s*```/.test(l)) { const b: string[] = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) b.push(lines[i++]); i++; out.push(<pre key={i} className="overflow-x-auto bg-sunk p-3 font-mono text-sm">{b.join('\n')}</pre>); continue }
    const kind = /^\s*[-*•]\s+/.test(l) ? 'ul' : /^\s*\d+[.)]\s+/.test(l) ? 'ol' : null
    if (kind) {
      const rx = kind === 'ul' ? /^\s*[-*•]\s+/ : /^\s*\d+[.)]\s+/, items: string[] = [], start = parseInt(l) || 1
      while (i < lines.length && rx.test(lines[i])) items.push(lines[i++].replace(rx, ''))
      const L = kind; out.push(<L key={i} start={kind === 'ol' ? start : undefined} className={`grid gap-1 pl-5 ${kind === 'ul' ? 'list-disc' : 'list-decimal'}`}>{items.map((x, n) => <li key={n}>{inline(x)}</li>)}</L>); continue
    }
    if (l.trim()) { const h = l.match(/^#{1,4}\s+(.*)/); out.push(h ? <h3 key={i} className="pt-1 text-lg font-bold">{inline(h[1])}</h3> : <p key={i}>{inline(l)}</p>) }
    i++
  }
  return <div className="grid gap-2 break-words">{out}</div>
}
export const CALL_STATUS: Record<string, string> = { created: 'Starting', queued: 'Dialling', ringing: 'Ringing', 'in-progress': 'On the call', completed: 'Call ended', busy: 'Line busy', 'no-answer': 'No answer', failed: 'Call failed', canceled: 'Cancelled' }
