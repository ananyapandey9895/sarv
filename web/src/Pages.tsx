import { AudioLines, MessageSquare, Phone, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { faceFrom } from '../../shared/agent.ts'
import { BRAND } from '../../shared/brand.ts'
import { api, prettyPhone, type Call } from './api'
import { Composer } from './Composer'
import { AgentFace, FaceArt } from './Face'
import { LanguagePicker, LocationPicker } from './Pickers'
import { studio } from './Studio'
import { CALL_STATUS, useApp, useOpen } from './ui'

const IDEAS = ['A gym buddy who won’t let me skip', 'My dadi, teaching me her recipes in Hinglish', 'Someone to quiz me for UPSC every night', 'A trip planner for broke weekends from Delhi', 'A calm friend for when I overthink']
/** The app's first screen. Opens on asking, or on making an agent at /make. */
export function Home({ start }: { start: 'make' | 'ask' }) {
  const app = useApp(), open = useOpen(), { status, agents } = app, [mode, setMode] = useState<'make' | 'ask'>(start), [text, setText] = useState(''), [n, setN] = useState(0), [name, setName] = useState('')
  // With nothing typed, the face cycles through the ideas. Once typing starts, every letter changes it.
  useEffect(() => { if (text || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const t = setInterval(() => setN(x => (x + 1) % IDEAS.length), 2600); return () => clearInterval(t) }, [!text])
  // Adding a file starts the chat it will be asked about in.
  const chat = useRef<Promise<string>>(undefined)
  const startChat = () => chat.current ??= api('POST', '/conversations', { agent: 'auto', language: app.language }).then(c => c.id as string, e => { chat.current = undefined; throw e })
  const make = (idea: string) => { studio.idea = idea; app.go('/new') }
  const tab = (m: typeof mode, label: string) => <button aria-pressed={mode === m} onClick={() => setMode(m)} className={`btn ${mode === m ? 'bg-line-strong text-paper' : 'bg-soft text-ink hover:bg-pale'}`}>{label}</button>
  const [first, second, line] = mode === 'make' ? ['Make an agent', 'of your own.', 'Describe the agent you want and it’s made for you, ready to chat. You can change anything later.'] : ['Just ask.', 'Get it done.', 'Type or talk in your own language. The right agent answers.']
  return (
    <div className="h-full overflow-y-auto"><div className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-6 sm:px-6 sm:py-10">
      <section className="grass grid grid-cols-[minmax(0,1fr)] gap-8 pb-12 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid grid-cols-[minmax(0,1fr)] content-center gap-5">
          <FaceArt face={faceFrom(text.trim() || IDEAS[n])} look className="size-28 xl:hidden" />
          <h1 className="text-[clamp(2.75rem,8vw,5.25rem)] leading-[0.92] font-bold">{first}<br /><span className="text-link">{second}</span></h1>
          <p className="max-w-xl text-lg">{line}</p>
          <div className="flex flex-wrap gap-2">{tab('ask', 'Just ask something')}{tab('make', 'Make an agent')}</div>
          <div>{mode === 'make' ? <div className="grid gap-3">
            <input aria-label="Agent name" className="field" placeholder="Name your agent (optional), e.g. PG Finder" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
            <Composer key="make" big autoFocus onText={setText} onSend={t => make(name.trim() ? `${t}\n\nPlease name the agent “${name.trim()}”.` : t)} sendLabel="Make it" language={app.language} placeholder="What should it do? e.g. Find a PG near Indiranagar under ₹15,000, then call the listings to check rent, deposit and availability." />
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">Language</span><LanguagePicker value={app.language} onChange={app.setLanguage} /></div>
          </div> : <Composer key="ask" onText={setText} chat={startChat} onSend={async (t, file) => open('auto', { text: t, file }, file && await chat.current)} onVoice={() => open('auto', { voice: true })} language={app.language} placeholder="Ask anything" />}</div>
          {mode === 'ask' && <div className="flex flex-wrap gap-2"><LanguagePicker value={app.language} onChange={app.setLanguage} /><LocationPicker value={app.location} onChange={app.setLocation} />{status.telephony.provider && <a className="btn-line tabular-nums" href={`tel:${status.telephony.number}`}><Phone className="size-4" aria-hidden />{prettyPhone(status.telephony.number)}</a>}</div>}
          {!status.services.sarvam && <p role="alert">Agents can’t answer yet. Add <code className="font-mono">SARVAM_API_KEY</code> to the server’s <code className="font-mono">.env</code> file and restart it.</p>}
        </div>
        <FaceArt face={faceFrom(text.trim() || IDEAS[n])} look className="size-80 self-end max-xl:hidden" />
      </section>
      {agents.length > 0 && <section className="grid gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-3xl font-bold">Your agents</h2>{agents.filter(a => a.mine).length > 1 && <p className="text-muted">Type @everyone in a chat to hear from three of them at once.</p>}</div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{agents.map(a => <li key={a.id} className="panel grid content-between gap-4 p-5">
          <a href={'/a/' + a.id} onClick={e => { e.preventDefault(); app.go('/a/' + a.id) }} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4"><AgentFace agent={a} size="lg" /><span><strong className="block font-title text-2xl leading-none">{a.name}</strong><span className="mt-1 line-clamp-2 block text-muted">{a.description}</span></span></a>
          <div className="flex flex-wrap items-center gap-2"><button className="btn-booth" onClick={() => open(a.id)} aria-label={`Chat with ${a.name}`}><MessageSquare className="size-4" aria-hidden />Chat</button><button className="btn-line" onClick={() => open(a.id, { voice: true })} aria-label={`Talk to ${a.name}`}><AudioLines className="size-4" aria-hidden />Talk</button>{!a.mine && <span className="text-sm text-muted">Shared with you</span>}</div>
        </li>)}</ul>
      </section>}
      <section className="grid gap-4"><h2 className="text-3xl font-bold">Ready when you are</h2><p className="max-w-2xl text-muted">Specialists for everyday needs. Ask in your own language and the right one answers.</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{status.agents.map(a => <li key={a.id}><button className="flex h-full panel w-full items-center gap-4 p-4 text-left hover:bg-pale" onClick={() => open(a.id)} aria-label={`Chat with ${a.name}`}><AgentFace agent={a} size="md" /><span><strong className="block">{a.name}</strong><span className="line-clamp-2 block text-sm text-muted">{a.description}</span></span></button></li>)}</ul></section>
    </div></div>
  )
}
const MODE: Record<string, string> = { call_me: 'We called you', inbound: 'You called us', ai_task: 'AI called for you', bridge: 'Connected you' }
export function Calls() {
  const app = useApp(), [list, setList] = useState<Call[] | null>(null), [err, setErr] = useState('')
  useEffect(() => { api<Call[]>('GET', '/calls').then(setList, e => setErr(e.message)) }, [app.calls])
  return <Page title="Calls">
    {err && <p role="alert">{err}</p>}{!list && !err && <div className="breathe h-24 bg-sunk" aria-label="Loading calls" />}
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
  return <Page title="How your agents are doing">{err && <p role="alert">{err}</p>}{!d && !err && <div className="breathe h-40 bg-sunk" aria-label="Loading" />}
    {d && !d.agents.length && <p>Nothing to show yet. Ask an agent something and come back.</p>}
    {d?.agents.length > 0 && <section className="grid gap-3"><h2 className="text-xl font-bold">Agents</h2><T head={['Agent', 'Answers', 'Usual time', 'Completed', 'Helpful votes']} rows={d.agents.map((a: any) => { const f = d.feedback.find((x: any) => x.agent_id === a.agent_id); return [agent(a.agent_id)?.name ?? 'Deleted agent', a.turns, ms(a.median_ms), pct(a.ok_rate), f ? `${f.up} of ${f.up + f.down}` : 'None yet'] })} /></section>}
    {d?.tools.length > 0 && <section className="grid gap-3"><h2 className="text-xl font-bold">Live lookups</h2><T head={['Lookup', 'Uses', 'Usual time', 'Worked']} rows={d.tools.map((t: any) => [t.name.replaceAll('_', ' '), t.uses, ms(t.median_ms), pct(t.ok_rate)])} /></section>}
  </Page>
}
/** Asks for a reset link. It gives the same answer whether or not the account exists. */
function Forgot({ email: known, back }: { email: string; back: () => void }) {
  const { status } = useApp(), by = status.services.passwordReset, [email, setEmail] = useState(known), [sent, setSent] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const ask = async () => { setBusy(true); setErr(''); try { await api('POST', '/forgot', { email }); setSent(true) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  return <section className="panel grid gap-4 p-5"><h2 className="text-xl font-bold">Forgot your password?</h2>
    {!by ? <p>Password reset isn’t set up on this server yet. Ask whoever runs it to connect an email service.</p>
      : sent ? <p role="status">If {email} has an account, {by === 'email' ? 'a reset link is on its way. Check your spam folder too.' : 'a reset link is now in the window where Yapper is running, because email isn’t set up on this server.'} The link works for 30 minutes.</p>
      : <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void ask() }}><p className="text-muted">Enter your email to get a link for choosing a new one.</p><div className="grid gap-1"><label htmlFor="email" className="font-semibold">Email</label><input id="email" type="email" autoComplete="email" required className="field" value={email} onChange={e => setEmail(e.target.value)} /></div>{err && <p role="alert" className="text-alert">{err}</p>}<div><button className="btn-booth" disabled={busy}>Get a reset link</button></div></form>}
    <div><button className="btn-line" onClick={back}>Back to sign in</button></div></section>
}
/** Opened from a reset link. The secret is read from the address once, then cleared from it. */
export function Reset() {
  const app = useApp(), [token] = useState(() => location.hash.slice(1)), [password, setPassword] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { history.replaceState(null, '', '/reset') }, [])
  const save = async () => { setBusy(true); setErr(''); try { app.setUser(await api('POST', '/reset', { token, password })); app.refreshList(); void app.refreshAgents(); app.toast('Your password is changed. You’re signed in.'); app.go('/home') } catch (e) { setErr((e as Error).message); setBusy(false) } }
  return <Page title="Choose a new password">{!token ? <p>This page needs the link from your reset email. You can ask for a new one from Settings.</p>
    : <form className="panel grid gap-3 p-5" onSubmit={e => { e.preventDefault(); void save() }}><div className="grid gap-1"><label htmlFor="new" className="font-semibold">New password</label><input id="new" type="password" autoComplete="new-password" required minLength={8} maxLength={200} aria-describedby="new-hint" className="field" value={password} onChange={e => setPassword(e.target.value)} /><p id="new-hint" className="text-sm text-muted">At least 8 characters. This signs you out everywhere else.</p></div>{err && <p role="alert" className="text-alert">{err}</p>}<div><button className="btn-booth" disabled={busy}>Save new password</button></div></form>}
    <div><button className="btn-line" onClick={() => app.go('/settings')}>Go to Settings</button></div></Page>
}
export function Settings() {
  const app = useApp(), { user, status } = app
  const [mode, setMode] = useState<'register' | 'login' | 'forgot'>('register'), [f, setF] = useState({ name: '', email: '', password: '' }), [pin, setPin] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [rem, setRem] = useState<any[]>([])
  useEffect(() => { void api('GET', '/reminders').then(setRem).catch(() => {}) }, [])
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); try { await fn() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  const field = (k: 'name' | 'email' | 'password', label: string, type: string, auto: string) => <div className="grid gap-1"><label htmlFor={k} className="font-semibold">{label}</label><input id={k} type={type} autoComplete={auto} className="field" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></div>
  const s = status.services, rows: [string, boolean, string][] = [['Sarvam AI', s.sarvam, 'Chat, speech and translation'], ['Google Places', s.googlePlaces, 'Phone numbers and ratings. OpenStreetMap is used without it'], ...status.sources.map((x): [string, boolean, string] => [x.name, !x.missing.length, x.for]), ['Phone calls', !!status.telephony.provider, status.telephony.provider ?? 'Not set up'], ['WhatsApp', !!s.whatsapp, s.whatsapp ?? 'Not set up']]
  return <Page title="Settings">
    {err && <p role="alert" className="text-alert">{err}</p>}
    {user.isGuest && mode === 'forgot' ? <Forgot email={f.email} back={() => setMode('login')} /> : user.isGuest ? <section className="panel grid gap-4 p-5"><h2 className="text-xl font-bold">{mode === 'register' ? 'Create your account' : 'Sign in'}</h2><p className="text-muted">Keeps your agents and chats on any device and turns on phone calls.</p>
      <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void run(async () => { const u = await api('POST', '/' + mode, { email: f.email, password: f.password, ...(f.name ? { name: f.name } : {}) }); app.setUser(u); app.refreshList(); app.toast(`Welcome, ${u.name}.`) }) }}>
        {mode === 'register' && field('name', 'Name', 'text', 'name')}{field('email', 'Email', 'email', 'email')}{field('password', 'Password', 'password', mode === 'register' ? 'new-password' : 'current-password')}
        <div className="flex flex-wrap gap-2"><button className="btn-booth" disabled={busy}>{mode === 'register' ? 'Create account' : 'Sign in'}</button><button type="button" className="btn-line" onClick={() => setMode(mode === 'register' ? 'login' : 'register')}>{mode === 'register' ? 'I have an account' : 'I’m new here'}</button>{mode === 'login' && <button type="button" className="btn-line" onClick={() => setMode('forgot')}>Forgot password?</button>}</div>
      </form></section>
      : <section className="panel grid gap-4 p-5"><h2 className="text-xl font-bold">{user.name}</h2><p>{user.email}</p><p>{user.phone ? `Phone verified: ${prettyPhone(user.phone)}` : 'No phone verified yet. Use “Call me” in any chat to verify yours.'}</p>
        {user.phone && <form className="grid gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { app.setUser(await api('PATCH', '/me', { pin })); setPin(''); app.toast('Phone PIN saved.') }) }}><label htmlFor="pin" className="font-semibold">{user.hasPin ? 'Change phone PIN' : 'Set a phone PIN'}</label><p className="text-muted">When you call us, key this in to continue your last chat.</p><div className="flex gap-2"><input id="pin" className="field w-32 tabular-nums" inputMode="numeric" type="password" autoComplete="off" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} /><button className="btn-line" disabled={busy || pin.length !== 4}>Save PIN</button></div></form>}
        <div><button className="btn-line" onClick={() => run(async () => { await api('POST', '/logout'); location.href = '/' })}>Sign out</button></div></section>}
    <section className="grid gap-3"><h2 className="text-xl font-bold">Reminders</h2>{!rem.length ? <p className="text-muted">None saved. Ask General Assistant to remind you of something.</p> : <ul className="panel divide-y divide-line">{rem.map(r => <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2"><span><strong>{r.text}</strong><span className="block text-muted">{new Date(r.due).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></span><button className="btn-line" onClick={() => { setRem(rem.filter(x => x !== r)); void api('POST', `/reminders/${r.id}/done`) }}>Done</button></li>)}</ul>}</section>
    <section className="grid gap-3"><h2 className="text-xl font-bold">What’s connected</h2><ul className="panel divide-y divide-line">{rows.map(([n, on, d]) => <li key={n} className="flex items-center justify-between gap-4 px-4 py-3"><span><strong>{n}</strong><span className="block text-muted">{d}</span></span><span className={on ? 'font-semibold text-good' : 'text-muted'}>{on ? 'On' : 'Off'}</span></li>)}</ul></section>
    <section className="grid gap-3"><h2 className="text-xl font-bold">Your data</h2><p>Chats and call transcripts are deleted after {status.retentionDays} days without activity. Call audio is recorded only if you turn that on for a search in Find and call. Those recordings are kept by the phone provider until you delete the search, or all your data here.</p>
      {sure ? <div className="flex flex-wrap items-center gap-2"><p>This deletes your account, agents, chats and calls for good.</p><button className="btn-alert" disabled={busy} onClick={() => run(async () => { await api('DELETE', '/me'); localStorage.clear(); location.href = '/' })}>Delete everything</button><button className="btn-line" onClick={() => setSure(false)}>Keep it</button></div> : <div><button className="btn-line" onClick={() => setSure(true)}><Trash2 className="size-4" aria-hidden />Delete my data</button></div>}</section>
  </Page>
}
