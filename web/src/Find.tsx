import { ExternalLink, FileText, MapPin, Phone, PhoneForwarded, PhoneOff, PhoneOutgoing, Plus, Search, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BRAND } from '../../shared/brand.ts'
import { api, prettyPhone, type Call, type Investigation, type InvestigationRow, type Lead } from './api'
import { LocationPicker } from './Pickers'
import { Toggle } from './Studio'
import { CALL_STATUS, useApp } from './ui'

const EXAMPLE = 'Need a caterer in Indiranagar, Bengaluru for 40 people on Saturday, vegetarian, under ₹20,000.\n\nAlready found:\nAsha Caterers, 99000 01111, Kannada\n\nAsk about the menu, delivery and advance payment.'
const STATE: Record<Investigation['status'], string> = { draft: 'Not started', researching: 'Searching', ready: 'Ready to review', running: 'Calling', reporting: 'Writing report', completed: 'Done', failed: 'Didn’t work' }
const Title = ({ children, line, action }: { children: ReactNode; line?: string; action?: ReactNode }) => <header className="flex flex-wrap items-end justify-between gap-4"><div className="min-w-0"><h1 className="text-4xl font-bold sm:text-5xl">{children}</h1>{line && <p className="mt-2 max-w-2xl text-lg">{line}</p>}</div>{action}</header>
const Shell = ({ children }: { children: ReactNode }) => <div className="h-full overflow-y-auto"><div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-8 sm:px-6">{children}</div></div>
const Box = ({ title, line, children }: { title: string; line?: string; children: ReactNode }) => <section className="panel grid grid-cols-[minmax(0,1fr)] content-start gap-4 p-5"><div><h2 className="text-2xl font-bold">{title}</h2>{line && <p className="mt-1 text-muted">{line}</p>}</div>{children}</section>

/** Where a search starts: say what you need, and paste any contacts you already have. */
export function Find() {
  const app = useApp(), [list, setList] = useState<InvestigationRow[] | null>(null), [name, setName] = useState(BRAND), [goal, setGoal] = useState(''), [find, setFind] = useState(true), [record, setRecord] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const phone = app.status.telephony
  useEffect(() => { api<InvestigationRow[]>('GET', '/investigations').then(setList, e => setErr(e.message)) }, [])
  const start = async () => {
    setBusy(true); setErr('')
    try { const x = await api<Investigation>('POST', '/investigations', { goal, agentName: name, find, record, location: app.location }); app.go('/find/' + x.id) } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return <Shell>
    <Title line="Say what you need. Get real places with phone numbers, choose who to call, and an AI caller asks your questions and compares the answers.">Find it. <span className="text-link">Call them all.</span></Title>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <form className="panel grid gap-4 p-5" onSubmit={e => { e.preventDefault(); void start() }}>
        <div className="grid gap-1.5"><label htmlFor="goal" className="font-semibold">What do you need?</label><textarea id="goal" autoFocus className="field min-h-52 py-2" value={goal} maxLength={4000} required minLength={8} placeholder={EXAMPLE} onChange={e => setGoal(e.target.value)} /><p className="text-sm text-muted">Any shop, service or place works: a plumber, a clinic, a restaurant, a PG. Include the area and city. You can also paste names and numbers you already have.</p></div>
        <div className="grid gap-1.5"><label htmlFor="caller" className="font-semibold">Your caller’s name</label><input id="caller" className="field" value={name} maxLength={40} required onChange={e => setName(e.target.value)} /></div>
        <Toggle on={find} onChange={setFind} label="Find more places for me" hint="Turn this off to call only the numbers you paste." />
        {phone.provider && phone.can.record && <Toggle on={record} onChange={setRecord} label="Record the calls" hint="The caller says at the start that the call is recorded." />}
        {err && <p role="alert" className="text-alert">{err}</p>}
        <div className="flex flex-wrap gap-2"><button className="btn-booth" disabled={busy || goal.trim().length < 8}><Search className="size-4" aria-hidden />Find contacts</button><LocationPicker value={app.location} onChange={app.setLocation} /></div>
      </form>
      <Box title="What happens next"><ol className="grid gap-3">{['Your brief becomes a list of contacts and questions.', 'You check the numbers, languages and what may be shared. Nobody is called yet.', 'You press call. Your caller phones them one at a time, and you can read along live.', 'You get a ranked report of what each one said.'].map((t, i) => <li key={t} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3"><span className="font-title text-2xl leading-none text-link">{i + 1}</span><span>{t}</span></li>)}</ol></Box>
    </div>
    {!!list?.length && <section className="grid gap-3"><h2 className="text-3xl font-bold">Your searches</h2><ul className="grid gap-3">{list.map(x => <li key={x.id}><a href={'/find/' + x.id} onClick={e => { e.preventDefault(); app.go('/find/' + x.id) }} className="panel flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-pale"><span className="min-w-0"><strong className="line-clamp-1">{x.requirement ?? x.goal}</strong><span className="text-muted">{new Date(x.created).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></span><span className="font-semibold">{STATE[x.status]}</span></a></li>)}</ul></section>}
  </Shell>
}

export function FindOne({ id }: { id: string }) {
  const app = useApp(), [x, setX] = useState<Investigation | null>(null), [err, setErr] = useState(''), started = useRef(false)
  const load = useCallback(() => api<Investigation>('GET', '/investigations/' + id).then(setX, e => setErr(e.message)), [id])
  const run = useCallback(async (goal?: string) => { setErr(''); setX(v => v && { ...v, status: 'researching', error: null, goal: goal ?? v.goal }); try { setX(await api('POST', `/investigations/${id}/run`, { goal })) } catch { await load() } }, [id, load])
  useEffect(() => { void load(); return app.onEvent(e => { if (e.type === 'investigation' && e.id === id) void load() }) }, [id])
  // A new search starts itself, once.
  useEffect(() => { if (x?.status === 'draft' && !started.current) { started.current = true; void run() } }, [x?.status])
  // Live updates arrive over the socket. This covers a dropped connection.
  useEffect(() => { if (!x || !['researching', 'running', 'reporting'].includes(x.status)) return; const t = setInterval(load, 8000); return () => clearInterval(t) }, [x?.status, load])
  if (!x) return <Shell>{err ? <><p role="alert">{err}</p><div><button className="btn-booth" onClick={() => app.go('/find')}>Start a new search</button></div></> : <div className="breathe h-40 bg-sunk" aria-label="Loading" />}</Shell>
  if (x.status === 'draft' || x.status === 'researching') return <Shell><Title line={x.goal}>Finding contacts</Title><p role="status" className="breathe text-lg">Reading your brief and looking for real places with phone numbers. This can take up to a minute.</p></Shell>
  if (x.status === 'failed') return <Shell><Title>That didn’t work</Title><p role="alert">{x.error}</p><Again x={x} run={run} /></Shell>
  if (x.status === 'ready') return <Review key={x.contacts.length + x.goal} x={x} setX={setX} run={run} />
  return <Progress x={x} setX={setX} />
}
function Again({ x, run }: { x: Investigation; run: (goal: string) => void }) {
  const [goal, setGoal] = useState(x.goal)
  return <form className="panel grid gap-3 p-5" onSubmit={e => { e.preventDefault(); run(goal) }}><label htmlFor="again" className="font-semibold">Your brief</label><textarea id="again" className="field min-h-32 py-2" value={goal} maxLength={4000} minLength={8} required onChange={e => setGoal(e.target.value)} /><div><button className="btn-line"><Search className="size-4" aria-hidden />Search again</button></div></form>
}

/** Nothing is dialled until the button here is pressed. */
function Review({ x, setX, run }: { x: Investigation; setX: (x: Investigation) => void; run: (goal?: string) => void }) {
  const app = useApp(), { telephony } = app.status, b = x.brief!
  const [contacts, setContacts] = useState(x.contacts), [questions, setQuestions] = useState(b.questions.join('\n')), [share, setShare] = useState(b.share), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const picked = contacts.filter(c => c.selected && c.phone), edit = (id: string, e: Partial<Lead>) => setContacts(l => l.map(c => c.id === id ? { ...c, ...e } : c))
  const save = (add?: object) => api<Investigation>('PATCH', `/investigations/${x.id}`, { contacts: contacts.map(({ id, selected, language }) => ({ id, selected, language })), questions: questions.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 8).map(s => s.slice(0, 200)), share, add })
  const act = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await f() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  const launch = () => act(async () => { await save(); setX(await api('POST', `/investigations/${x.id}/launch`)) })
  return <Shell>
    <Title line={b.requirement}>Check before calling</Title>
    {b.notes.map(n => <p key={n} className="border-l-4 border-line-strong pl-3">{n}</p>)}
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <Box title={`Contacts (${contacts.filter(c => c.phone).length})`} line="Tick the ones to call. Each number shows where it came from.">
          {!contacts.length && <p>No places were found. Change your brief, or add a number yourself.</p>}
          <ul className="grid gap-3">{contacts.map(c => <Contact key={c.id} c={c} inv={x.id} edit={e => edit(c.id, e)} />)}</ul>
          <AddContact busy={busy} add={(c, done) => act(async () => { setX(await save(c)); done() })} />
        </Box>
        {b.listings.length > 0 && <Box title="Listings to read" line="Pages on listing sites. Open one to see its photos and contact options."><ul className="grid gap-3">{b.listings.map(l => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer noopener" className="font-semibold text-link underline">{l.title}</a><p className="text-sm text-muted">{l.site}{l.price && `, ${l.price} seen on page`}</p></li>)}</ul></Box>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <Box title="The call">
          <p><strong>{x.agentName}</strong> says it’s an AI, then: “{b.about}”</p>
          <div className="grid gap-1.5"><label htmlFor="questions" className="font-semibold">Questions, one per line</label><textarea id="questions" className="field min-h-40 py-2" value={questions} maxLength={1600} onChange={e => setQuestions(e.target.value)} /></div>
          <div className="grid gap-2"><p className="font-semibold">May share about you</p>{share.length ? <ul className="grid gap-2">{share.map(s => <li key={s} className="flex items-center justify-between border-2 border-line bg-paper pl-3"><span className="min-w-0 break-words">{s}</span><button className="btn-icon" aria-label={`Don’t share: ${s}`} onClick={() => setShare(share.filter(k => k !== s))}><X className="size-4" /></button></li>)}</ul> : <p className="text-muted">Nothing</p>}</div>
          {x.record && <p>These calls are recorded, and {x.agentName} says so at the start.</p>}
          {err && <p role="alert" className="text-alert">{err}</p>}
          {!telephony.provider ? <p>AI calling isn’t connected on this server yet. You can still dial any number yourself. <span className="text-muted">Missing: {('missing' in telephony && telephony.missing.join(', ')) || 'an https PUBLIC_URL'}.</span></p>
            : app.user.isGuest ? <div><button className="btn-booth" onClick={() => app.go('/settings')}>Sign in to call</button></div>
            : <button className="btn-booth min-h-14 text-lg" disabled={busy || !picked.length} onClick={launch}><PhoneOutgoing className="size-5" aria-hidden />{busy ? 'One moment' : picked.length ? `Call ${picked.length} ${picked.length === 1 ? 'contact' : 'contacts'} now` : 'Choose who to call'}</button>}
        </Box>
        <Again x={x} run={run} />
      </div>
    </div>
  </Shell>
}
function Contact({ c, inv, edit }: { c: Lead; inv: string; edit: (e: Partial<Lead>) => void }) {
  const { status, user, toast } = useApp(), [busy, setBusy] = useState(false), can = status.telephony.provider && status.telephony.can.bridge && user.phone
  const connect = async () => { setBusy(true); try { toast((await api('POST', `/investigations/${inv}/connect`, { contact: c.id })).message) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) } }
  return <li className={`grid gap-2 border-3 p-4 ${c.selected ? 'border-line-strong bg-pale' : 'border-line bg-paper'}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3"><input type="checkbox" className="size-5 shrink-0 accent-booth" checked={c.selected && !!c.phone} disabled={!c.phone} onChange={e => edit({ selected: e.target.checked })} /><span className="min-w-0"><strong className="block text-lg break-words">{c.name}</strong>{!c.phone && <span className="text-muted">No phone number listed</span>}</span></label>
      {c.phone && <label className="text-sm"><span className="sr-only">Language for {c.name}</span><select className="field" value={c.language} onChange={e => edit({ language: e.target.value })}>{status.languages.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>}
    </div>
    {c.address && <p className="text-muted">{c.address}</p>}
    <p className="flex flex-wrap gap-x-4">{c.distanceKm != null && <span>{c.distanceKm} km away</span>}{c.rating && <span>{c.rating} from {c.ratings} ratings</span>}{c.hours && <span>{c.hours}</span>}</p>
    {c.notes && <p>{c.notes}</p>}
    <div className="flex flex-wrap gap-2">{c.phone && <a className="btn-line tabular-nums" href={`tel:${c.phone}`}><Phone className="size-4" aria-hidden />{prettyPhone(c.phone)}</a>}{c.phone && can && <button className="btn-line" disabled={busy} onClick={connect}><PhoneForwarded className="size-4" aria-hidden />Connect me</button>}{c.url && <a className="btn-line" href={c.url} target="_blank" rel="noreferrer noopener">{c.address || c.distanceKm != null ? <MapPin className="size-4" aria-hidden /> : <ExternalLink className="size-4" aria-hidden />}{c.address || c.distanceKm != null ? 'Map' : 'Page'}</a>}</div>
    <p className="text-sm text-muted">Source: {c.source}{c.phone && c.why && `. Language: ${c.why}`}</p>
  </li>
}
function AddContact({ add, busy }: { add: (c: object, done: () => void) => void; busy: boolean }) {
  const [name, setName] = useState(''), [phone, setPhone] = useState('')
  return <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" onSubmit={e => { e.preventDefault(); add({ name, phone }, () => { setName(''); setPhone('') }) }}><input aria-label="Name" className="field" value={name} maxLength={80} required placeholder="Add a name" onChange={e => setName(e.target.value)} /><input aria-label="Phone number" type="tel" className="field" value={phone} maxLength={25} required placeholder="Phone number" onChange={e => setPhone(e.target.value)} /><button className="btn-line" disabled={busy}><Plus className="size-4" aria-hidden />Add</button></form>
}

const STEP: Record<string, number> = { created: 10, queued: 20, ringing: 40, 'in-progress': 70 }
/** Calls in progress, then the report. Transcripts stay readable below it. */
function Progress({ x, setX }: { x: Investigation; setX: (x: Investigation) => void }) {
  const app = useApp(), [open, setOpen] = useState<string | null>(null), [busy, setBusy] = useState(false)
  // The socket has the newest line. The loaded copy covers calls from before this page opened.
  const calls = x.calls.map(c => { const live = app.calls[c.id]; return live && (live.transcript.length >= c.transcript.length) && !(c.summary && !live.summary) ? { ...live, recorded: live.recorded || c.recorded } : c })
  const rows = x.contacts.filter(c => c.selected && c.phone).map(c => ({ c, call: calls.find(k => k.contact === c.id) }))
  const over = (k?: Call) => !!k && !(k.status in STEP), done = rows.filter(r => over(r.call)).length, running = x.status === 'running'
  const shown = calls.find(k => k.id === open) ?? calls.find(k => !over(k)) ?? calls.at(-1), post = async (p: string) => { setBusy(true); try { setX(await api('POST', `/investigations/${x.id}/${p}`)) } catch (e) { app.toast((e as Error).message, 'error') } finally { setBusy(false) } }
  const remove = async () => { if (!confirm('Delete this search, its transcripts and its recordings?')) return; try { await api('DELETE', '/investigations/' + x.id); app.go('/find') } catch (e) { app.toast((e as Error).message, 'error') } }
  return <Shell>
    <Title line={x.brief?.requirement} action={running ? <button className="btn-alert" disabled={busy || x.stopped} onClick={() => post('stop')}><PhoneOff className="size-4" aria-hidden />{x.stopped ? 'Stopping' : 'Stop calling'}</button> : x.status === 'completed' && <button className="btn-line" onClick={remove}><Trash2 className="size-4" aria-hidden />Delete</button>}>{running ? 'Calling now' : x.status === 'reporting' ? 'Writing your report' : 'What they said'}</Title>
    {x.error && <p role="alert" className="text-alert">{x.error}</p>}
    {x.status === 'reporting' && <p role="status" className="breathe text-lg">Comparing the answers.</p>}
    {x.status === 'completed' && !x.report && <div><button className="btn-booth" disabled={busy} onClick={() => post('report')}><FileText className="size-4" aria-hidden />Write the report</button></div>}
    {x.report && <ReportView x={x} />}
    <Box title="Calls" line={`${done} of ${rows.length} finished`}>
      <div className="h-3 border-2 border-line-strong bg-paper" role="progressbar" aria-label="Calls finished" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done}><div className="h-full bg-booth" style={{ width: `${rows.length ? done / rows.length * 100 : 0}%` }} /></div>
      <ul className="grid gap-2">{rows.map(({ c, call }) => <li key={c.id}><button disabled={!call} aria-pressed={!!call && shown?.id === call.id} onClick={() => setOpen(call!.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-3 border-line bg-paper p-3 text-left aria-pressed:border-line-strong aria-pressed:bg-pale sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_8rem]">
        <span className="min-w-0"><strong className="block truncate">{c.name}</strong><span className="text-muted tabular-nums">{prettyPhone(c.phone!)}</span></span>
        <span className="max-sm:text-right">{app.status.languages.find(l => l.id === c.language)?.label}</span>
        <span className="font-semibold">{call ? CALL_STATUS[call.status] ?? call.status : running && !x.stopped ? 'Waiting' : 'Not called'}</span>
        <span className="h-2 bg-line" aria-hidden><span className="block h-full bg-booth" style={{ width: `${!call ? 0 : over(call) ? 100 : STEP[call.status]}%` }} /></span>
        {call?.error && <span className="col-span-full text-alert">{call.error}</span>}
      </button></li>)}</ul>
    </Box>
    {shown && <Conversation call={shown} live={!over(shown)} />}
  </Shell>
}
function Conversation({ call, live }: { call: Call; live: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (live && box.current) box.current.scrollTop = box.current.scrollHeight }, [call.transcript.length, live])
  return <Box title={live ? 'Live conversation' : 'Conversation'} line={call.name ?? undefined}>
    {call.recorded && <audio controls preload="none" className="w-full" src={`/api/calls/${call.id}/recording`} aria-label={`Recording of the call with ${call.name}`} />}
    <div ref={box} className="grid max-h-[28rem] content-start gap-3 overflow-y-auto" aria-live={live ? 'polite' : 'off'}>
      {!call.transcript.length && <p className="text-muted">{live ? 'Waiting for them to pick up.' : 'Nobody spoke on this call.'}</p>}
      {call.transcript.map((t, i) => <div key={i} className={`grid max-w-[85%] gap-1 ${t.ai ? 'justify-self-end' : 'justify-self-start'}`}><p className={`text-sm text-muted ${t.ai ? 'text-right' : ''}`}>{t.who}{t.at && `, ${new Date(t.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`}</p><p className={`border-2 border-line-strong px-3 py-2 break-words ${t.ai ? 'bg-booth text-on-booth' : 'bg-paper'}`}>{t.text}</p></div>)}
    </div>
  </Box>
}
function ReportView({ x }: { x: Investigation }) {
  const r = x.report!, List = ({ title, items }: { title: string; items: string[] }) => items.length ? <div><h4 className="font-bold">{title}</h4><ul className="list-disc pl-5">{items.map((t, i) => <li key={i}>{t}</li>)}</ul></div> : null
  return <>
    <Box title="In short"><p className="text-lg">{r.summary}</p></Box>
    {r.ranked.length > 0 && <ol className="grid gap-4">{r.ranked.map((k, i) => { const c = x.contacts.find(y => y.id === k.contact); return c && <li key={k.contact} className="panel grid gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-xl font-bold">{i + 1}. {c.name}</h3>{i === 0 && r.ranked.length > 1 && <p className="font-semibold text-good">Best match</p>}</div><p className="border-2 border-line-strong bg-pale px-3 py-1 font-bold tabular-nums">{k.score} out of 10</p></div>
      <p>{k.verdict}</p><div className="grid gap-4 sm:grid-cols-2"><List title="What they said" items={k.findings} /><List title="Still to ask" items={k.missing} /></div>
      {c.phone && <div><a className="btn-line tabular-nums" href={`tel:${c.phone}`}><Phone className="size-4" aria-hidden />{prettyPhone(c.phone)}</a></div>}
    </li> })}</ol>}
    {r.next.length > 0 && <Box title="Next steps"><ul className="grid gap-3">{r.next.map((n, i) => <li key={i}><strong>{n.title}</strong>{n.priority === 'high' && <span className="ml-2 font-semibold text-link">Do this first</span>}<p>{n.detail}</p></li>)}</ul></Box>}
  </>
}
