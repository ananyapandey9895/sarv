import { AudioLines, MessageSquare, Phone, Trash2 } from 'lucide-react'
import { Landing } from './Landing'
import { useEffect, useState } from 'react'
import { faceFrom } from '../../shared/agent.ts'
import { BRAND } from '../../shared/brand.ts'
import { api, prettyPhone, type Call } from './api'
import { Composer } from './Composer'
import { AgentFace } from './Face'
import { PixelYapper } from './PixelYapper'
import { LanguagePicker, LocationPicker } from './Pickers'
import { studio } from './Studio'
import { CALL_STATUS, useApp, useOpen } from './ui'

const IDEAS = ['A PG hunter near Indiranagar under ₹15,000 who calls to check availability', 'A gym buddy who won’t let me skip', 'My dadi, teaching me her recipes in Hinglish', 'Someone to quiz me for UPSC every night', 'A calm friend for when I overthink']
export function Home() { return <Landing /> }

function YapNudge() {
  const lines = ['I’ll check the listing and call once you approve.', 'Gym at 7. I’ve heard every excuse. Try me.', 'I found three places. Want me to check availability?']
  const [n, setN] = useState(0)
  return <div className="grid justify-items-start gap-4"><p role="status" className="border-2 border-[#292631] bg-[#fffdf5] px-4 py-3 shadow-[4px_4px_0_#292631]">{lines[n]}</p><button className="border-2 border-[#292631] bg-[#f0ede2] px-4 py-2 font-semibold" onClick={() => setN((n+1)%lines.length)}>Another yap</button></div>
}
const MODE: Record<string, string> = { call_me: 'We called you', inbound: 'You called us', ai_task: 'AI called for you', bridge: 'Connected you' }
export function Calls() {
  const app = useApp(), [list, setList] = useState<Call[] | null>(null), [err, setErr] = useState('')
  useEffect(() => { api<Call[]>('GET', '/calls').then(setList, e => setErr(e.message)) }, [app.calls])
  return <Page title="Calls">
    {err && <p role="alert">{err}</p>}{!list && !err && <div className="breathe h-24 rounded-xl bg-sunk" aria-label="Loading calls" />}
    {list?.length === 0 && <p>No calls yet. When an agent calls someone for you, the summary shows up here.</p>}
    {list?.map(c => <article key={c.id} className="panel grid gap-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">{MODE[c.mode]}{['ai_task', 'bridge'].includes(c.mode) ? `: ${c.name}` : ''}</h2><p className="text-muted">{new Date(c.created).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
      <p className="font-semibold">{CALL_STATUS[c.status] ?? c.status}{c.error ? `. ${c.error}` : ''}</p>
      {c.summary && <><p>{c.summary.summary}</p>{c.summary.next_steps.length > 0 && <ul className="list-disc pl-5">{c.summary.next_steps.map(s => <li key={s}>{s}</li>)}</ul>}</>}
      {c.transcript.length > 0 && <details><summary className="min-h-11 content-center font-semibold text-link">Transcript</summary><dl className="grid gap-2">{c.transcript.map((t, i) => <div key={i}><dt className="text-muted">{t.who}</dt><dd>{t.text}</dd></div>)}</dl></details>}
      {c.conversationId && <div><button className="btn-line" onClick={() => app.go('/c/' + c.conversationId)}>Open conversation</button></div>}
    </article>)}
  </Page>
}
export const Page = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="h-full overflow-y-auto"><div className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-8"><h1 className="text-5xl font-bold">{title}</h1>{children}</div></div>

export function Insights() {
  const { agent } = useApp(), [d, setD] = useState<any>(null), [err, setErr] = useState('')
  useEffect(() => { api('GET', '/insights').then(setD, e => setErr(e.message)) }, [])
  const ms = (n: number) => n == null ? 'Not timed' : `${(n / 1000).toFixed(1)} s`, pct = (n: number) => `${Math.round(n * 100)}%`
  const T = ({ head, rows }: { head: string[]; rows: (string | number)[][] }) => <div className="panel overflow-x-auto"><table className="w-full tabular-nums"><thead><tr className="border-b border-line-strong text-left">{head.map((h, i) => <th key={h} className={`px-4 py-3 ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{r.map((c, j) => <td key={j} className={`px-4 py-3 ${j ? 'text-right' : ''}`}>{c}</td>)}</tr>)}</tbody></table></div>
  return <Page title="How your agents are doing">{err && <p role="alert">{err}</p>}{!d && !err && <div className="breathe h-40 rounded-xl bg-sunk" aria-label="Loading" />}
    {d && !d.agents.length && <p>Nothing to show yet. Ask an agent something and come back.</p>}
    {d?.agents.length > 0 && <section className="grid gap-3"><h2 className="text-xl font-bold">Agents</h2><T head={['Agent', 'Answers', 'Usual time', 'Completed', 'Helpful votes']} rows={d.agents.map((a: any) => { const f = d.feedback.find((x: any) => x.agent_id === a.agent_id); return [agent(a.agent_id)?.name ?? 'Deleted agent', a.turns, ms(a.median_ms), pct(a.ok_rate), f ? `${f.up} of ${f.up + f.down}` : 'None yet'] })} /></section>}
    {d?.tools.length > 0 && <section className="grid gap-3"><h2 className="text-xl font-bold">Live lookups</h2><T head={['Lookup', 'Uses', 'Usual time', 'Worked']} rows={d.tools.map((t: any) => [t.name.replaceAll('_', ' '), t.uses, ms(t.median_ms), pct(t.ok_rate)])} /></section>}
  </Page>
}
export function Settings() {
  const app = useApp(), { user, status } = app
  const [mode, setMode] = useState<'register' | 'login'>('register'), [f, setF] = useState({ name: '', email: '', password: '' }), [pin, setPin] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [rem, setRem] = useState<any[]>([])
  useEffect(() => { void api('GET', '/reminders').then(setRem).catch(() => {}) }, [])
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); try { await fn() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  const field = (k: 'name' | 'email' | 'password', label: string, type: string, auto: string) => <div className="grid gap-1"><label htmlFor={k} className="font-semibold">{label}</label><input id={k} type={type} autoComplete={auto} className="field" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></div>
  const s = status.services, rows: [string, boolean, string][] = [['Sarvam AI', s.sarvam, 'Chat, speech and translation'], ['Google Places', s.googlePlaces, 'Phone numbers and ratings. OpenStreetMap is used without it'], ['Web search', s.webSearch, 'Property, government and shopping results'], ['Job listings', s.jobs, 'Adzuna'], ['Mandi prices', s.mandi, 'data.gov.in'], ['Phone calls', !!status.telephony.provider, status.telephony.provider ?? 'Not set up'], ['WhatsApp', !!s.whatsapp, s.whatsapp ?? 'Not set up']]
  return <Page title="Settings">
    {err && <p role="alert" className="text-alert">{err}</p>}
    {user.isGuest ? <section className="panel grid gap-4 p-5"><h2 className="text-xl font-bold">{mode === 'register' ? 'Create your account' : 'Sign in'}</h2><p className="text-muted">Keeps your agents and chats on any device and turns on phone calls.</p>
      <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void run(async () => { const u = await api('POST', '/' + mode, { email: f.email, password: f.password, ...(f.name ? { name: f.name } : {}) }); app.setUser(u); app.refreshList(); app.toast(`Welcome, ${u.name}.`) }) }}>
        {mode === 'register' && field('name', 'Name', 'text', 'name')}{field('email', 'Email', 'email', 'email')}{field('password', 'Password', 'password', mode === 'register' ? 'new-password' : 'current-password')}
        <div className="flex flex-wrap gap-2"><button className="btn-booth" disabled={busy}>{mode === 'register' ? 'Create account' : 'Sign in'}</button><button type="button" className="btn-line" onClick={() => setMode(mode === 'register' ? 'login' : 'register')}>{mode === 'register' ? 'I have an account' : 'I’m new here'}</button></div>
      </form></section>
      : <section className="panel grid gap-4 p-5"><h2 className="text-xl font-bold">{user.name}</h2><p>{user.email}</p><p>{user.phone ? `Phone verified: ${prettyPhone(user.phone)}` : 'No phone verified yet. Use “Call me” in any chat to verify yours.'}</p>
        {user.phone && <form className="grid gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { app.setUser(await api('PATCH', '/me', { pin })); setPin(''); app.toast('Phone PIN saved.') }) }}><label htmlFor="pin" className="font-semibold">{user.hasPin ? 'Change phone PIN' : 'Set a phone PIN'}</label><p className="text-muted">When you call us, key this in to continue your last chat.</p><div className="flex gap-2"><input id="pin" className="field w-32 tabular-nums" inputMode="numeric" type="password" autoComplete="off" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} /><button className="btn-line" disabled={busy || pin.length !== 4}>Save PIN</button></div></form>}
        <div><button className="btn-line" onClick={() => run(async () => { await api('POST', '/logout'); location.href = '/' })}>Sign out</button></div></section>}
    <section className="grid gap-3"><h2 className="text-xl font-bold">Reminders</h2>{!rem.length ? <p className="text-muted">None saved. Ask Daily Life to remind you of something.</p> : <ul className="panel divide-y divide-line">{rem.map(r => <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2"><span><strong>{r.text}</strong><span className="block text-muted">{new Date(r.due).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></span><button className="btn-line" onClick={() => { setRem(rem.filter(x => x !== r)); void api('POST', `/reminders/${r.id}/done`) }}>Done</button></li>)}</ul>}</section>
    <section className="grid gap-3"><h2 className="text-xl font-bold">What’s connected</h2><ul className="panel divide-y divide-line">{rows.map(([n, on, d]) => <li key={n} className="flex items-center justify-between gap-4 px-4 py-3"><span><strong>{n}</strong><span className="block text-muted">{d}</span></span><span className={on ? 'font-semibold text-good' : 'text-muted'}>{on ? 'On' : 'Off'}</span></li>)}</ul></section>
    <section className="grid gap-3"><h2 className="text-xl font-bold">Your data</h2><p>Chats and call transcripts are deleted after {status.retentionDays} days without activity. {BRAND} does not record call audio.</p>
      {sure ? <div className="flex flex-wrap items-center gap-2"><p>This deletes your account, agents, chats and calls for good.</p><button className="btn-alert" disabled={busy} onClick={() => run(async () => { await api('DELETE', '/me'); localStorage.clear(); location.href = '/' })}>Delete everything</button><button className="btn-line" onClick={() => setSure(false)}>Keep it</button></div> : <div><button className="btn-line" onClick={() => setSure(true)}><Trash2 className="size-4" aria-hidden />Delete my data</button></div>}</section>
  </Page>
}
