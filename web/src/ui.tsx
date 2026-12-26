import { Briefcase, Building2, Car, GraduationCap, HeartPulse, Landmark, Map as MapIcon, Scale, Sparkles, Sprout, Wallet, X, type LucideIcon } from 'lucide-react'
import { createContext, Fragment, useContext, useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import type { Agent, Call, Loc, Status, User } from './api'

const ICONS: Record<string, LucideIcon> = { 'heart-pulse': HeartPulse, 'building-2': Building2, 'graduation-cap': GraduationCap, scale: Scale, wallet: Wallet, briefcase: Briefcase, map: MapIcon, landmark: Landmark, sprout: Sprout, car: Car, sparkles: Sparkles }
export const AgentIcon = ({ agent, className = 'size-5' }: { agent?: Agent; className?: string }) => { const I = ICONS[agent?.icon ?? ''] ?? Sparkles; return <I className={className} aria-hidden /> }

const HUE: Record<string, number> = { health: 15, realestate: 185, tutor: 255, legal: 305, finance: 150, career: 50, travel: 225, government: 280, agriculture: 130, auto: 340, daily: 90 }
/** New agents get a colour from their id, so nobody has to pick one. */
export const hue = (id = '') => ({ '--hue': HUE[id] ?? [...id].reduce((n, c) => n + c.charCodeAt(0) * 47, 0) % 360 }) as CSSProperties
export const AgentTile = ({ agent, big }: { agent?: Agent; big?: boolean }) => <span className={`tile ${big ? 'size-14 rounded-2xl' : 'size-9 rounded-xl'}`} style={hue(agent?.id)}><AgentIcon agent={agent} className={big ? 'size-8' : 'size-5'} /></span>
/** Ringo: two eyes and a telephone receiver for a smile. */
export const Ringo = ({ className = '' }: { className?: string }) => <svg viewBox="0 0 32 32" className={className} aria-hidden><circle cx="16" cy="16" r="16" className="fill-white" /><g className="fill-on-booth"><circle cx="11" cy="11.5" r="2" /><circle cx="21" cy="11.5" r="2" /><circle cx="8.8" cy="18.8" r="2.9" /><circle cx="23.2" cy="18.8" r="2.9" /></g><path d="M8.8 19.500Q16 28.500 23.200 19.500" className="fill-none stroke-on-booth" strokeWidth="3.2" strokeLinecap="round" /></svg>

export interface App {
  status: Status; user: User; setUser: (u: User) => void; language: string; setLanguage: (l: string) => void
  location: Loc | null; setLocation: (l: Loc | null) => void; go: (path: string) => void; toast: (t: string, tone?: 'info' | 'error') => void
  calls: Record<string, Call>; onEvent: (f: (e: any) => void) => () => void; agent: (id?: string | null) => Agent | undefined; refreshList: () => void
}
export const Ctx = createContext<App>(null!)
export const useApp = () => useContext(Ctx)

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) ref.current?.close() }} aria-label={title}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-line bg-raised p-0 text-ink shadow-pop backdrop:bg-sunk/80">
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
  if (/^`.+`$/.test(p)) return <code key={i} className="rounded bg-sunk px-1 font-mono text-[0.9em]">{p.slice(1, -1)}</code>
  return <Fragment key={i}>{p}</Fragment>
})
/** Renders a small, safe subset of markdown as React elements. No HTML is ever injected. */
export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length;) {
    const l = lines[i]
    if (/^\s*```/.test(l)) { const b: string[] = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) b.push(lines[i++]); i++; out.push(<pre key={i} className="overflow-x-auto rounded-lg bg-sunk p-3 font-mono text-sm">{b.join('\n')}</pre>); continue }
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
