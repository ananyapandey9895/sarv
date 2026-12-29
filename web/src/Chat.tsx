import { FileText, Languages, Mic, MicOff, Pencil, Phone, PhoneOff, Square, ThumbsDown, ThumbsUp, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BRAND } from '../../shared/brand.ts'
import { api, prettyPhone, stream, type Added, type Agent, type Call, type Conversation, type Message } from './api'
import { Cards } from './Cards'
import { Composer } from './Composer'
import { LanguagePicker, LocationPicker } from './Pickers'
import { AgentFace } from './Face'
import { CALL_STATUS, Dialog, Rich, useApp } from './ui'
import { BrowserVoice, type VoiceState } from './voice'

const TOOL: Record<string, string> = { find_places: 'Looking for places nearby', search_properties: 'Checking property sites', search_jobs: 'Looking for openings', web_search: 'Searching the web', official_search: 'Checking government sites', get_weather: 'Checking the forecast', get_route: 'Working out the route', mandi_prices: 'Getting mandi prices', calculate_emi: 'Doing the maths', plan_budget: 'Adding up your budget', make_quiz: 'Writing your quiz', request_call: 'Preparing the call', create_reminder: 'Saving your reminder', helplines: 'Finding the right number', set_location: 'Finding that place', handoff_to_agent: 'Bringing in a specialist', remember: 'Making a note', forget: 'Forgetting that' }
const STATE: Record<VoiceState, string> = { connecting: 'Connecting', listening: 'Listening', hearing: 'Hearing you', thinking: 'Thinking', speaking: 'Speaking', interrupted: 'Listening', ended: 'Ended' }
/** Work to start as soon as a new conversation opens. */
export const pending: { id?: string; text?: string; file?: Added; voice?: boolean; call?: boolean } = {}
interface Live { text: string; cards: any[]; agent: string; also: string[]; tool?: string }
const blank = (agent: string): Live => ({ text: '', cards: [], agent, also: [] })

export function Chat({ id }: { id: string }) {
  const app = useApp()
  const [conv, setConv] = useState<Conversation | null>(null), [err, setErr] = useState(''), [live, setLive] = useState<Live | null>(null)
  const [voice, setVoice] = useState<VoiceState | null>(null), [level, setLevel] = useState(0), [muted, setMuted] = useState(false), [heard, setHeard] = useState(''), [callMe, setCallMe] = useState(false)
  const ctrl = useRef<AbortController | null>(null), bv = useRef<BrowserVoice | null>(null), end = useRef<HTMLDivElement>(null), latest = useRef<HTMLDivElement>(null)
  const load = useCallback(() => api<Conversation>('GET', `/conversations/${id}`).then(c => { setConv(c); setErr('') }, e => setErr(e.message)), [id])

  const apply = (e: any) => {
    if (e.type === 'message') { setConv(c => c && { ...c, messages: [...c.messages, e.message] }); setLive(null) }
    else if (e.type === 'agent') setLive(l => ({ ...(l ?? blank(e.agent)), agent: e.agent, also: e.also ?? l?.also ?? [] }))
    else if (e.type === 'emergency') setLive(l => ({ ...(l ?? blank('health')), agent: 'health' }))
    else if (e.type === 'tool') setLive(l => l && { ...l, tool: e.state === 'start' ? e.label ?? TOOL[e.name] ?? 'Working' : undefined })
    else if (e.type === 'text') setLive(l => ({ ...(l ?? blank('daily')), text: (l?.text ?? '') + e.text, tool: undefined }))
    else if (e.type === 'card') setLive(l => ({ ...(l ?? blank('daily')), cards: [...(l?.cards ?? []), e.card] }))
    else if (e.type === 'error') app.toast(e.message, 'error')
  }
  const addUser = (content: string, channel: string, file?: Added) => setConv(c => c && { ...c, messages: [...c.messages, { id: 'tmp' + Date.now(), role: 'user', agent_id: null, channel, content, cards: file ? [{ type: 'file', ...file }] : [] } as Message] })
  const send = useCallback(async (text: string, file?: Added) => {
    addUser(text, 'web', file); setLive(blank(''))
    const c = ctrl.current = new AbortController()
    try { await stream(id, text, file?.id, apply, c.signal) } catch (e) { if (!c.signal.aborted) app.toast((e as Error).message, 'error') }
    await load(); setLive(null); app.refreshList()
  }, [id])
  const talk = useCallback(async () => {
    if (!app.status.services.sarvam) return app.toast('Voice needs a Sarvam API key on the server.', 'error')
    const v = bv.current = new BrowserVoice({
      onState: s => setVoice(s), onLevel: setLevel, onError: m => app.toast(m, 'error'), onEnd: () => { setVoice(null); setLive(null); bv.current = null; void load(); app.refreshList() },
      onEvent: m => {
        if (m.type === 'partial') setHeard(m.text)
        else if (m.type === 'user') { setHeard(''); setLive(blank('')); addUser(m.text, 'voice') }
        else if (m.type === 'turn') { apply(m.event); if (m.event.type === 'done') void load().then(() => setLive(null)) }
      },
    })
    try { await v.start(id) } catch (e) { app.toast((e as Error).message, 'error') }
  }, [id])

  useEffect(() => {
    setConv(null); setLive(null)
    void load().then(() => { if (pending.id === id) { const p = { ...pending }; delete pending.id; if (p.text) void send(p.text, p.file); if (p.voice) void talk(); if (p.call) setCallMe(true) } })
    const off = app.onEvent(e => { if ((e.type === 'conversation' && e.id === id) || (e.type === 'call' && e.call.conversationId === id && e.call.status === 'completed')) void load() })
    return () => { off(); ctrl.current?.abort(); bv.current?.stop() }
  }, [id])
  // Keep the latest question at the top, so long results never push the answer out of view.
  const asked = conv?.messages.findLast(m => m.role === 'user')?.id
  useEffect(() => { (latest.current ?? end.current)?.scrollIntoView({ block: 'start' }) }, [asked, conv?.messages.length, live?.cards.length])

  if (err) return <div className="grid h-full place-content-center gap-3 p-6 text-center"><p role="alert">{err}</p><button className="btn-line" onClick={() => app.go('/home')}>Back to all agents</button></div>
  if (!conv) return <div className="mx-auto grid w-full max-w-3xl content-start gap-4 p-4" aria-busy="true" aria-label="Loading conversation">{[1, 2, 3].map(i => <div key={i} className={`breathe h-16 bg-sunk ${i % 2 ? 'ml-auto w-1/2' : 'w-3/4'}`} />)}</div>
  const agent = app.agent(app.agent(conv.agent_id)?.custom ? conv.agent_id : live?.agent || conv.agent_id), actions = Object.fromEntries(conv.actions.map(a => [a.id, a.status]))
  const patch = (b: object) => api<Conversation>('PATCH', `/conversations/${id}`, b).then(c => setConv(x => x && { ...x, language: c.language, location: c.location }), e => app.toast(e.message, 'error'))

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-1 border-b-4 border-line-strong px-4 py-2">
        {agent && <AgentFace agent={agent} talking={voice === 'speaking'} />}<h1 className="mr-auto text-2xl font-bold">{agent?.custom ? <a href={'/a/' + agent.id} onClick={e => { e.preventDefault(); app.go('/a/' + agent.id) }}>{agent.name}</a> : agent?.name ?? BRAND}</h1>
        {agent?.mine && <button className="btn-line px-3" onClick={() => app.go(`/a/${agent.id}/edit`)}><Pencil className="size-4" aria-hidden />Edit</button>}
        <LanguagePicker value={conv.language} onChange={language => { app.setLanguage(language); void patch({ language }) }} />
        <LocationPicker value={conv.location} conversation={id} onChange={l => { app.setLocation(l); setConv({ ...conv, location: l }) }} />
        <button className="btn-booth px-3" onClick={() => setCallMe(true)}><Phone className="size-4" aria-hidden />Call me</button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-6">
          {!conv.messages.length && !live && <section className="grid gap-4">
            <AgentFace agent={agent} size="xl" look /><p className="max-w-prose text-lg">{agent?.description ?? 'Tell me what you need. I will bring in the right specialist.'}</p>
            <div className="grid justify-items-start gap-3">{(agent?.prompts ?? ['Find a hospital near me', '2BHK in Noida under ₹20,000', 'Mujhe resume banana hai']).map(p => <button key={p} className="edge min-h-11 bg-raised px-4 py-2 text-left hover:bg-pale" onClick={() => void send(p)}>{p}</button>)}</div>
          </section>}
          {conv.messages.map((m, i) => <div key={m.id} ref={m.id === asked ? latest : undefined} className="grid scroll-mt-4"><Bubble m={m} prev={conv.messages[i - 1]} actions={actions} ask={live ? undefined : send} language={conv.language} /></div>)}
          {!live && agent?.custom && !conv.messages.some(m => m.role === 'user') && <div className="flex flex-wrap gap-2">{agent.prompts.map(p => <button key={p} className="edge min-h-11 bg-raised px-4 py-2 text-left hover:bg-pale" onClick={() => void send(p)}>{p}</button>)}</div>}
          {live && <article className="grid gap-3" aria-live="polite" aria-busy="true">
            {live.agent && <Who id={live.agent} also={live.also} talking={!!live.text && !live.tool} />}
            <Cards cards={live.cards.filter(dial)} actions={actions} />
            {live.text && <Rich text={live.text} />}
            <Cards cards={live.cards.filter(c => !dial(c))} actions={actions} />
            {(!live.text || live.tool) && <p className="breathe text-muted">{live.tool ? live.tool : live.agent ? 'Thinking' : 'Finding the right specialist'}</p>}
          </article>}
          <div ref={end} />
        </div>
      </div>
      <PhoneStatus id={id} />
      <footer className="mx-auto w-full max-w-3xl px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {voice ? <Booth face={agent} state={voice} level={level} heard={heard} muted={muted} onMute={() => { const m = !muted; setMuted(m); if (bv.current) bv.current.muted = m }} onInterrupt={() => bv.current?.interrupt()} onEnd={() => bv.current?.stop()} />
          : <Composer chat={async () => id} onSend={send} onVoice={talk} busy={!!live} onStop={() => ctrl.current?.abort()} language={conv.language} placeholder={agent?.custom ? `Message ${agent.name}` : 'Type in any language'} autoFocus />}
        {!voice && agent?.mine && app.agents.filter(a => a.mine).length > 1 && <p className="pt-2 text-center text-sm text-muted">Bring in another agent with @ and its name, or @everyone.</p>}
        {agent?.notice && <p className="pt-2 text-center text-sm text-muted">{agent.notice}</p>}
      </footer>
      {callMe && <CallMe conv={conv} onClose={() => setCallMe(false)} />}
    </div>
  )
}
/** The booth: the panel that replaces the text box while you talk. */
function Booth({ face, state, level, heard, muted, onMute, onInterrupt, onEnd }: { face?: Agent; state: VoiceState; level: number; heard: string; muted: boolean; onMute: () => void; onInterrupt: () => void; onEnd: () => void }) {
  const bars = [0.35, 0.6, 0.85, 1, 0.75, 1, 0.8, 0.55, 0.3], loud = Math.min(1, level * 2.5)
  return (
    <section className="grid gap-4 border-3 border-line-strong bg-booth p-4 text-on-booth shadow-pixel" aria-label="Voice conversation">
      <div className="flex items-center gap-4">
        {face && <AgentFace agent={face} size="lg" talking={state === 'speaking'} />}
        <div className="flex h-14 items-center gap-1" aria-hidden>{bars.map((b, i) => <span key={i} className={`h-14 w-1.5 origin-center bg-on-booth transition-transform duration-100 ${state === 'speaking' || state === 'thinking' ? 'breathe' : ''}`} style={{ transform: `scaleY(${state === 'speaking' ? b * 0.8 : Math.max(0.08, loud * b)})`, animationDelay: `${i * 90}ms` }} />)}</div>
        <div className="min-w-0"><p className="text-xl font-bold" role="status">{muted && state !== 'speaking' ? 'You’re muted' : STATE[state]}</p><p className="truncate">{heard || (state === 'speaking' ? 'Speak any time to interrupt' : 'Say it in your own words')}</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn bg-booth hover:bg-booth-deep" onClick={onMute} aria-pressed={muted}>{muted ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}{muted ? 'Unmute' : 'Mute'}</button>
        {state === 'speaking' && <button className="btn bg-booth hover:bg-booth-deep" onClick={onInterrupt}><Square className="size-4" aria-hidden />Stop talking</button>}
        <button className="btn ml-auto bg-on-booth text-booth hover:opacity-90" onClick={onEnd}><PhoneOff className="size-4" aria-hidden />End</button>
      </div>
    </section>
  )
}
/** Numbers to dial always come before the words. */
const dial = (c: { type: string }) => c.type === 'helpline'
function Who({ id, also = [], talking }: { id: string; also?: string[]; talking?: boolean }) { const { agent } = useApp(); return <p className="flex items-center gap-2 font-semibold">{agent(id) && <AgentFace agent={agent(id)} talking={talking} />}{agent(id)?.name ?? 'An agent you no longer have'}{also.length > 0 && <span className="font-normal text-muted">with {also.map(a => agent(a)?.short).join(' and ')}</span>}</p> }

function Bubble({ m, prev, actions, ask, language }: { m: Message; prev?: Message; actions: Record<string, string>; ask?: (t: string) => void; language: string }) {
  const { toast, status } = useApp()
  const [fb, setFb] = useState(m.feedback ?? 0), [tr, setTr] = useState<string | null>(null), [busy, setBusy] = useState(false), audio = useRef<HTMLAudioElement | null>(null), [on, setOn] = useState(false)
  useEffect(() => () => audio.current?.pause(), [])
  if (m.role === 'user') return <div className="ml-auto max-w-[85%] panel px-4 text-ink py-2.5 break-words whitespace-pre-wrap">{m.cards.filter(c => c.type === 'file').map(c => <span key={c.id} className="mb-1 flex items-center gap-2 font-semibold"><FileText className="size-5 shrink-0" aria-hidden /><span className="min-w-0">{c.name}</span></span>)}{m.content}{m.channel !== 'web' && <span className="block text-sm">{{ voice: 'Spoken', phone: 'On the phone', whatsapp: 'On WhatsApp' }[m.channel]}</span>}</div>
  const guess = () => { const t = m.content; for (const [r, l] of [[/[\u0900-\u097F]/, language === 'mr' ? 'mr' : 'hi'], [/[\u0B80-\u0BFF]/, 'ta'], [/[\u0C00-\u0C7F]/, 'te'], [/[\u0980-\u09FF]/, 'bn'], [/[\u0C80-\u0CFF]/, 'kn'], [/[\u0D00-\u0D7F]/, 'ml'], [/[\u0A80-\u0AFF]/, 'gu'], [/[\u0A00-\u0A7F]/, 'pa']] as const) if (r.test(t)) return l; return language === 'hinglish' ? 'hinglish' : 'en' }
  const listen = async () => {
    if (on) { audio.current?.pause(); return setOn(false) }
    setBusy(true)
    try {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: (tr ?? m.content).slice(0, 5000), language: guess(), agent: m.agent_id ?? undefined }) })
      if (!r.ok) throw new Error((await r.json()).error)
      const a = audio.current = new Audio(URL.createObjectURL(await r.blob())); a.onended = () => setOn(false); await a.play(); setOn(true)
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const translate = async (to: string) => { if (!to) return setTr(null); setBusy(true); try { setTr((await api('POST', '/translate', { text: m.content.slice(0, 6000), to })).text) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) } }
  const vote = (v: 1 | -1) => { const n = fb === v ? 0 : v; setFb(n); void api('POST', `/messages/${m.id}/feedback`, { value: n }).catch(() => {}) }
  return (
    <article className="grid gap-3">
      {m.agent_id && (prev?.agent_id ?? '') !== m.agent_id && <Who id={m.agent_id} />}
      <Cards cards={m.cards.filter(dial)} actions={actions} />
      {m.content && <Rich text={tr ?? m.content} />}
      <Cards cards={m.cards.filter(c => !dial(c))} ask={ask} actions={actions} />
      {m.content && <div className="-ml-3 flex flex-wrap items-center text-muted">
        <button className="btn-icon text-muted" disabled={busy || !status.services.sarvam} onClick={listen} aria-label={on ? 'Stop reading aloud' : 'Read aloud'} title="Read aloud">{on ? <Square className="size-4 fill-current" /> : <Volume2 className="size-5" />}</button>
        <button className="btn-icon text-muted" aria-pressed={fb === 1} aria-label="Helpful" title="Helpful" onClick={() => vote(1)}><ThumbsUp className={`size-5 ${fb === 1 ? 'fill-current text-ink' : ''}`} /></button>
        <button className="btn-icon text-muted" aria-pressed={fb === -1} aria-label="Not helpful" title="Not helpful" onClick={() => vote(-1)}><ThumbsDown className={`size-5 ${fb === -1 ? 'fill-current text-ink' : ''}`} /></button>
        {status.services.sarvam && <label className="relative inline-flex items-center"><Languages className="pointer-events-none absolute left-3 size-5" aria-hidden /><span className="sr-only">Translate this answer</span><select disabled={busy} defaultValue="" onChange={e => translate(e.target.value)} className="min-h-11 bg-transparent pr-2 pl-10 text-muted hover:bg-sunk"><option value="">{tr ? 'Show original' : 'Translate'}</option>{status.languages.map(l => <option key={l.id} value={l.id}>{l.native}</option>)}</select></label>}
      </div>}
    </article>
  )
}
function PhoneStatus({ id }: { id: string }) {
  const { calls } = useApp()
  const c = Object.values(calls).filter(c => c.conversationId === id && !['completed', 'canceled'].includes(c.status)).at(-1)
  const [hidden, setHidden] = useState('')
  if (!c || hidden === c.id) return null
  const over = ['failed', 'busy', 'no-answer'].includes(c.status)
  return <div className="mx-auto w-full max-w-3xl px-4"><div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-1 panel px-4 py-3"><Phone className={`size-5 ${over ? '' : 'breathe'}`} aria-hidden /><p className="mr-auto"><strong>{CALL_STATUS[c.status] ?? c.status}</strong>{c.name && c.name !== 'You' ? `: ${c.name}` : ''}{c.error ? `. ${c.error}` : ''}</p>{c.code && !over && <p>Key in this code: <strong className="text-2xl tracking-widest tabular-nums">{c.code}</strong></p>}{over && <button className="btn-line" onClick={() => setHidden(c.id)}>Dismiss</button>}</div></div>
}
export function CallMe({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { status, user, go, toast } = useApp()
  const [phone, setPhone] = useState(user.phone?.slice(3) ?? ''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), t = status.telephony
  const start = async () => { setBusy(true); setErr(''); try { await api<Call>('POST', '/calls/me', { conversationId: conv.id, phone }); toast('Your phone will ring in a few seconds.'); onClose() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  return <Dialog title="Talk on the phone" onClose={onClose}>
    {'missing' in t ? <div className="grid gap-3"><p>Phone calls aren’t connected on this server yet. You can still talk here with the Talk button.</p><p className="text-muted">Whoever runs this server needs to set: {t.missing.join(', ')}.</p></div>
      : <div className="grid gap-5">
        <section className="grid gap-2"><h3 className="font-bold">Call us</h3><a className="btn-line text-lg tabular-nums" href={`tel:${t.number}`}><Phone className="size-4" aria-hidden />{prettyPhone(t.number)}</a>{user.phone && !user.hasPin && <p className="text-muted">Set a phone PIN in Settings to continue your chats when you call.</p>}</section>
        <section className="grid gap-2"><h3 className="font-bold">Or we call you</h3>
          {user.isGuest ? <><p>Create a free account so we know who we’re calling.</p><button className="btn-booth" onClick={() => { onClose(); go('/settings') }}>Create account</button></>
            : <form className="grid gap-2" onSubmit={e => { e.preventDefault(); void start() }}><label htmlFor="ph">Your mobile number</label><div className="flex items-center gap-2"><span className="font-semibold">+91</span><input id="ph" className="field tabular-nums" inputMode="tel" autoComplete="tel-national" value={phone} onChange={e => setPhone(e.target.value)} placeholder="10 digits" /></div><p className="text-muted">The agent picks up this conversation where you left it. The first time, you’ll key in a code from this screen.</p>{err && <p role="alert" className="text-alert">{err}</p>}<button className="btn-booth" disabled={busy}>{busy ? 'Calling' : 'Call me now'}</button></form>}
        </section></div>}
  </Dialog>
}
