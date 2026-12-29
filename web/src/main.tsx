import { ChartNoAxesColumn, Menu, MessageSquare, Moon, Phone, PhoneOutgoing, Plus, Settings as Gear, Sun, Trash2, X } from 'lucide-react'
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BRAND, BRAND_HI } from '../../shared/brand.ts'
import { AgentPage } from './AgentPage'
import { Landing } from './Landing'
import { Pet } from './Pet'
import { api, type Agent, type Call, type Conversation, type Loc, type Status, type User } from './api'
import { Chat } from './Chat'
import { Calls, Home, Insights, Reset, Settings } from './Pages'
import { drawGrass } from './grass'
import './styles.css'
import { AgentFace } from './Face'
import { Find, FindOne } from './Find'
import { Studio } from './Studio'
import { Ctx, type App as Ap } from './ui'

const stored = <T,>(k: string): T | null => { try { return JSON.parse(sessionStorage.getItem(k) ?? 'null') } catch { return null } }
function App() {
  const [status, setStatus] = useState<Status | null>(null), [user, setUser] = useState<User | null>(null), [err, setErr] = useState('')
  const [path, setPath] = useState(location.pathname), [list, setList] = useState<Conversation[]>([]), [calls, setCalls] = useState<Record<string, Call>>({}), [menu, setMenu] = useState(false)
  const [language, setLang] = useState(localStorage.getItem('language') ?? 'auto'), [loc, setLoc] = useState<Loc | null>(stored('location')), [toasts, setToasts] = useState<{ id: number; text: string; tone: string; go?: string; face?: string }[]>([]), [agents, setAgents] = useState<Agent[]>([])
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const subs = useRef(new Set<(e: any) => void>()), rung = useRef(new Set<string>())
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  const go = useCallback((p: string) => { history.pushState(null, '', p); setPath(p); setMenu(false) }, [])
  const toast = useCallback((text: string, tone = 'info', to?: { go: string; face: string }) => { const id = Date.now() + Math.random(); setToasts(t => [...t.slice(-2), { id, text, tone, ...to }]); setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), to ? 15000 : tone === 'error' ? 9000 : 6000) }, [])
  const refreshList = useCallback(() => void api('GET', '/conversations').then(setList).catch(() => {}), [])
  const refreshAgents = useCallback(() => api<Agent[]>('GET', '/agents').then(setAgents).catch(() => {}), [])
  const boot = useCallback(async () => { try { setErr(''); setStatus(await api('GET', '/status')); const u = await api<User>('POST', '/session'); setUser(u); if (u.prefs.language && !localStorage.getItem('language')) setLang(u.prefs.language); refreshList(); await refreshAgents() } catch (e) { setErr((e as Error).message) } }, [])
  useEffect(() => { void boot(); const f = () => setPath(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  useEffect(() => {
    if (!user) return
    let ws: WebSocket, timer: ReturnType<typeof setTimeout>, off = false
    const open = () => {
      ws = new WebSocket(`${location.origin.replace('http', 'ws')}/ws/events`)
      ws.onmessage = m => {
        const e = JSON.parse(m.data)
        if (e.type === 'call') setCalls(c => ({ ...c, [e.call.id]: e.call }))
        if (e.type === 'phone_verified') setUser(u => u && { ...u, phone: e.phone })
        if (e.type === 'checkin') { refreshList(); if (!location.pathname.includes(e.conversation)) toast(e.text, 'info', { go: '/c/' + e.conversation, face: e.agent }) }
        if (e.type === 'reminder' && !rung.current.has(e.reminder.id)) { rung.current.add(e.reminder.id); toast(`Reminder: ${e.reminder.text}`) }
        subs.current.forEach(f => f(e))
      }
      ws.onclose = () => { if (!off) timer = setTimeout(open, 3000) }
    }
    open()
    return () => { off = true; clearTimeout(timer); ws.close() }
  }, [user?.id])

  if (err) return <div className="grid h-full place-content-center gap-3 p-6 text-center"><p role="alert">{err}</p><button className="btn-booth" onClick={boot}>Try again</button><a className="text-link underline" href="tel:112">Emergency? Dial 112</a></div>
  if (!status || !user) return <div className="grid h-full place-content-center" aria-busy="true"><img src="/yapper.png" alt="Loading" className="breathe size-14 image-pixelated" /></div>
  const agent: Ap['agent'] = id => status.agents.find(a => a.id === id) ?? agents.find(a => a.id === id)
  const ctx: Ap = { status, user, setUser, language, setLanguage: l => { setLang(l); localStorage.setItem('language', l); void api('PATCH', '/me', { language: l }).catch(() => {}) }, location: loc, setLocation: l => { setLoc(l); sessionStorage.setItem('location', JSON.stringify(l)) }, go, toast, calls, onEvent: f => { subs.current.add(f); return () => { subs.current.delete(f) } }, agent, refreshList, agents, refreshAgents }
  const fid = path.match(/^\/find\/([\w-]+)/)?.[1]
  const cid = path.match(/^\/c\/([\w-]+)/)?.[1]
  const [, aid, edit] = path.match(/^\/a\/([\w-]+)(\/edit)?$/) ?? []
  const link = (p: string, label: string, I: typeof Phone) => <a href={p} aria-current={path === p ? 'page' : undefined} onClick={e => { e.preventDefault(); go(p) }} className="flex min-h-11 items-center gap-3 px-3 font-medium hover:bg-line aria-[current=page]:bg-line"><I className="size-5" aria-hidden />{label}</a>
  const remove = async (id: string) => { if (!confirm('Delete this conversation?')) return; try { await api('DELETE', '/conversations/' + id); refreshList(); if (cid === id) go('/home') } catch (e) { toast((e as Error).message, 'error') } }
  return (
    <Ctx value={ctx}>
      <div className={path === '/' ? "h-dvh overflow-hidden bg-[#f5f2e8] text-[#292631]" : "flex h-dvh flex-col lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]"}>
        {path !== '/' && <header className="flex items-center justify-between border-b-4 border-line-strong px-2 py-1 lg:hidden"><button className="btn-icon" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}><Menu className="size-6" /></button><Brand go={go} /><button className="btn-icon" aria-label="New chat" onClick={() => go('/home')}><Plus className="size-6" /></button></header>}
        {path !== '/' && menu && <button className="fixed inset-0 z-10 bg-black/70 lg:hidden" aria-label="Close menu" onClick={() => setMenu(false)} />}
        {path !== '/' && <nav aria-label="Main" className={`${menu ? 'fixed inset-y-0 left-0 z-20 flex w-72 ' : 'hidden'} flex-col gap-2 border-r-4 border-line-strong bg-sunk p-3 lg:static lg:flex lg:w-auto`}>
          <div className="flex items-center justify-between"><Brand go={go} /><button className="btn-icon lg:hidden" aria-label="Close menu" onClick={() => setMenu(false)}><X className="size-5" /></button></div>
          <button className="btn-booth" onClick={() => go('/home')}><MessageSquare className="size-4" aria-hidden />New chat</button>
          <button className="btn-line" onClick={() => go('/make')}><Plus className="size-4" aria-hidden />Make an agent</button>
          <button className="btn-line" aria-current={path.startsWith('/find') ? 'page' : undefined} onClick={() => go('/find')}><PhoneOutgoing className="size-4" aria-hidden />Find and call</button>
          <div className="min-h-0 flex-1 overflow-y-auto">{agents.length > 0 && <><h2 className="px-3 pt-2 pb-1 text-muted">Your agents</h2><ul className="mb-3">{agents.map(a => <li key={a.id}><a href={'/a/' + a.id} aria-current={aid === a.id ? 'page' : undefined} onClick={e => { e.preventDefault(); go('/a/' + a.id) }} className="flex min-h-11 items-center gap-3 px-3 font-semibold hover:bg-line aria-[current=page]:bg-line"><AgentFace agent={a} /><span className="truncate">{a.name}</span></a></li>)}</ul></>}<h2 className="px-3 pt-2 pb-1 text-muted">Chats</h2>
            {!list.length && <p className="px-3 text-muted">Your chats and calls will be listed here.</p>}
            <ul>{list.map(c => <li key={c.id} className={`group flex items-center hover:bg-line ${cid === c.id ? 'bg-line' : ''}`}><a href={'/c/' + c.id} aria-current={cid === c.id ? 'page' : undefined} onClick={e => { e.preventDefault(); go('/c/' + c.id) }} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-3"><AgentFace agent={agent(c.agent_id) ?? { id: c.agent_id }} /><span className="truncate">{c.title}</span></a><button className="btn-icon text-muted lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100" aria-label={`Delete ${c.title}`} onClick={() => remove(c.id)}><Trash2 className="size-4" /></button></li>)}</ul></div>
          <div className="grid border-t-4 border-line-strong pt-2">{link('/calls', 'Calls', Phone)}{link('/insights', 'Insights', ChartNoAxesColumn)}{link('/settings', user.isGuest ? 'Sign in and settings' : user.name, Gear)}
            <button className="flex min-h-11 items-center gap-3 px-3 font-medium hover:bg-line" onClick={() => { localStorage.setItem('theme', dark ? 'light' : 'dark'); setDark(!dark) }}>{dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}{dark ? 'Light theme' : 'Dark theme'}</button></div>
        </nav>}
        <main className={path === '/' ? "h-full overflow-y-auto" : "min-h-0 flex-1"}>{cid ? <Chat key={cid} id={cid} /> : fid ? <FindOne key={fid} id={fid} /> : path === '/find' ? <Find /> : path === '/calls' ? <Calls /> : path === '/insights' ? <Insights /> : path === '/settings' ? <Settings /> : path === '/reset' ? <Reset /> : path === '/new' ? <Studio key="new" /> : aid ? edit ? <Studio key={aid} id={aid} /> : <AgentPage key={aid} id={aid} /> : path === '/' ? <Landing /> : <Home key={path} start={path === '/make' ? 'make' : 'ask'} />}</main>
      </div>
      <Pet />
      <div className="pointer-events-none fixed inset-x-0 top-16 z-30 grid justify-items-center gap-2 px-4" aria-live="assertive">{toasts.map(t =><p key={t.id} className={`pointer-events-auto edge max-w-md px-4 py-3 ${t.tone === 'error' ? 'bg-alert text-on-alert' : 'bg-ink text-paper'}`}>{t.go ? <button className="flex items-center gap-3 text-left" onClick={() => { go(t.go!); setToasts(x => x.filter(y => y.id !== t.id)) }}><AgentFace agent={agent(t.face) ?? { id: t.face! }} size="md" talking /><span className="line-clamp-3">{t.text}</span></button> : t.text}</p>)}</div>
    </Ctx>
  )
}
const Brand = ({ go }: { go: (p: string) => void }) => <a href="/home" onClick={e => { e.preventDefault(); go('/home') }} className="flex min-h-11 items-center gap-2 px-2 text-xl font-bold"><img src="/yapper.png" alt="" className="size-9 image-pixelated" /><span className="font-title text-[26px] leading-none">{BRAND}</span>{BRAND_HI && <span lang="hi" className="text-sm font-normal text-muted">{BRAND_HI}</span>}</a>
drawGrass()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
