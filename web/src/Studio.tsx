import { ChevronLeft, ChevronRight, Dices, WandSparkles } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_CALL_PLAYBOOK, faceFrom, PARTS, SKILL_IDS, SKILLS, TONE_IDS, TONES, VOICE_IDS, VOICES, type AgentDraft, type Checkin, type Face, type Part } from '../../shared/agent.ts'
import { api, type Agent } from './api'
import { FaceArt } from './Face'
import { useApp, useOpen } from './ui'

/** The sentence someone typed on the home page, picked up here. */
export const studio: { idea?: string } = {}
const PART: Record<Part, string> = { head: 'Body', eyes: 'Eyes', mouth: 'Mouth', top: 'Hat', extra: 'Extra', color: 'Colour' }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const checkinText = (c: Checkin) => `${c.days.length === 7 ? 'Every day' : c.days.toSorted().map(d => DAYS[d]).join(', ')} at ${new Date(`2000-01-01T${c.time}`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
const randomFace = () => faceFrom(crypto.randomUUID())

/** At /new, turns the sentence into an agent and opens its chat. With an id, edits an agent that exists. */
export function Studio({ id }: { id?: string }) {
  const app = useApp(), open = useOpen()
  const [d, setD] = useState<AgentDraft | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(''), [idea, setIdea] = useState(studio.idea ?? '')
  const set = (x: Partial<AgentDraft>) => setD(v => v && { ...v, ...x })
  const here = useRef(true)
  const make = async (text: string) => {
    setErr('')
    try {
      const a = await api<Agent>('POST', '/agents', await api<AgentDraft>('POST', '/agents/draft', { idea: text }))
      await app.refreshAgents()
      // Someone who has moved on to another page is told, not pulled back.
      if (!here.current) return app.toast(`${a.name} is ready.`)
      history.replaceState(null, '', '/make') // Back returns to the prompt, not to this finished step.
      await open(a.id)
      if (here.current && location.pathname === '/make') app.go('/a/' + a.id)
    } catch (e) { if (here.current) setErr((e as Error).message); else app.toast((e as Error).message, 'error') }
  }
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  useEffect(() => {
    if (id) { api<Agent>('GET', '/agents/' + id).then(a => a.mine ? setD({ name: a.name, tagline: a.description, tone: a.tone!, instructions: a.instructions!, greeting: a.greeting!, prompts: a.prompts, skills: a.skills!, voice: a.voice ?? null, callsYou: a.callsYou ?? null, face: a.face!, checkin: a.checkin ?? null, callPlaybook: a.callPlaybook ?? DEFAULT_CALL_PLAYBOOK }) : app.go('/a/' + id), e => setErr(e.message)); return }
    if (studio.idea) { const text = studio.idea; delete studio.idea; void make(text) } else if (!idea) app.go('/make')
  }, [])
  const tidy = (): AgentDraft => ({ ...d!, prompts: d!.prompts.map(p => p.trim()).filter(Boolean), callPlaybook: d!.callPlaybook ?? DEFAULT_CALL_PLAYBOOK })
  const change = async () => { if (!ask.trim() || busy) return; setBusy(true); setErr(''); try { setD(await api('POST', '/agents/draft', { idea: ask, current: tidy() })); setAsk('') } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  const save = async () => {
    setBusy(true); setErr('')
    try {
      const a = await api<Agent>('PUT', '/agents/' + id, tidy())
      await app.refreshAgents(); app.toast(`${a.name} is updated.`); app.go('/a/' + id)
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  if (!d) return <Building failed={err} idea={idea} setIdea={setIdea} retry={id ? undefined : () => void make(idea)} />
  return (
    <div className="h-full overflow-y-auto"><div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
      <section className="arrive panel grid gap-4 p-5 lg:sticky lg:top-6" aria-label="Your agent">
        <FaceArt face={d.face} look className="aspect-square w-full max-w-72 justify-self-center border-3 border-line-strong bg-pale lg:max-w-none" label={`${d.name}’s face`} />
        <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-4xl font-bold">{d.name || 'No name yet'}</h1><button className="btn-line px-4" onClick={() => set({ face: randomFace() })}><Dices className="size-5" aria-hidden />New face</button></div>
        <p>{d.tagline}</p>
        <div className="grid grid-cols-2 gap-2">{(Object.keys(PARTS) as Part[]).map(p => <Stepper key={p} label={PART[p]} onStep={n => set({ face: { ...d.face, [p]: (d.face[p] + n + PARTS[p]) % PARTS[p] } as Face })} />)}</div>
      </section>

      <form className="grid gap-6" onSubmit={e => { e.preventDefault(); void save() }}>
        <section className="grid gap-3 border-3 border-line-strong bg-booth p-5 text-on-booth shadow-pixel">
          <label htmlFor="change" className="font-title text-2xl leading-none font-bold">Not quite right? Say what to change</label>
          <div className="flex flex-wrap gap-2"><input id="change" className="field w-auto min-w-0 flex-[1_1_14rem]" value={ask} maxLength={1000} onChange={e => setAsk(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void change() } }} placeholder="Make it funnier, and talk in Hinglish" /><button type="button" className="btn-line" disabled={busy || !ask.trim()} onClick={change}><WandSparkles className="size-5" aria-hidden />{busy ? 'Working' : 'Change it'}</button></div>
        </section>
        <Box title="Who it is">
          <Row id="name" label="Name"><input id="name" className="field" value={d.name} maxLength={40} required onChange={e => set({ name: e.target.value })} /></Row>
          <Row id="tag" label="What it does for you"><input id="tag" className="field" value={d.tagline} maxLength={140} onChange={e => set({ tagline: e.target.value })} /></Row>
          <fieldset className="grid gap-2"><legend className="mb-2 font-semibold">Personality</legend><div className="flex flex-wrap gap-2">{TONE_IDS.map(t => <Chip key={t} on={d.tone === t} onClick={() => set({ tone: t })}>{TONES[t].label}</Chip>)}</div><p className="text-muted">{TONES[d.tone].how}</p></fieldset>
          <Row id="you" label="What it calls you"><input id="you" className="field" value={d.callsYou ?? ''} maxLength={40} placeholder="Boss, beta, your nickname" onChange={e => set({ callsYou: e.target.value })} /></Row>
          <Row id="voice" label="Voice"><select id="voice" className="field" value={d.voice ?? ''} onChange={e => set({ voice: (e.target.value || null) as AgentDraft['voice'] })}><option value="">Best match for the language</option>{VOICE_IDS.map(v => <option key={v} value={v}>{VOICES[v]}</option>)}</select></Row>
        </Box>
        <Box title="What it can do"><div className="grid gap-2 sm:grid-cols-2">{SKILL_IDS.map(s => { const on = d.skills.includes(s) || s === 'calls', core = s === 'calls'; return <label key={s} className={`flex min-h-16 items-center gap-3 border-3 px-4 py-2 ${on ? 'border-line-strong bg-pale' : 'border-line bg-paper'}`}><input type="checkbox" className="size-5 shrink-0 accent-booth" checked={on} disabled={core} onChange={() => !core && set({ skills: on ? d.skills.filter(x => x !== s) : [...d.skills, s] })} /><span><span className="block font-semibold">{SKILLS[s].label}{core ? ' (core)' : ''}</span><span className="block text-sm text-muted">{core ? 'Every agent can call people for its job, after you approve the call.' : SKILLS[s].hint}</span></span></label> })}</div></Box>
        <Box title="Phone job playbook"><p className="text-muted">This is the plan the agent follows when it prepares a call.</p><Row id="call-goal" label="Call goal"><textarea id="call-goal" className="field min-h-20 py-2" value={d.callPlaybook?.goal ?? ''} placeholder="Check whether the PG has a room available this month." onChange={e => set({ callPlaybook: { ...(d.callPlaybook ?? DEFAULT_CALL_PLAYBOOK), goal: e.target.value } })} /></Row><Row id="call-questions" label="Questions to ask"><textarea id="call-questions" className="field min-h-24 py-2" value={(d.callPlaybook?.questions ?? []).join('\n')} placeholder="Is a room available?\nWhat is the deposit?\nWhen can I visit?" onChange={e => set({ callPlaybook: { ...(d.callPlaybook ?? DEFAULT_CALL_PLAYBOOK), questions: e.target.value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8) } })} /></Row><Row id="call-share" label="Details it may share"><textarea id="call-share" className="field min-h-20 py-2" value={(d.callPlaybook?.share ?? []).join('\n')} placeholder="Budget: ₹15,000/month\nMove-in: next month" onChange={e => set({ callPlaybook: { ...(d.callPlaybook ?? DEFAULT_CALL_PLAYBOOK), share: e.target.value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8) } })} /></Row><Row id="call-stop" label="Stop conditions"><textarea id="call-stop" className="field min-h-20 py-2" value={(d.callPlaybook?.stopConditions ?? DEFAULT_CALL_PLAYBOOK.stopConditions).join('\n')} onChange={e => set({ callPlaybook: { ...(d.callPlaybook ?? DEFAULT_CALL_PLAYBOOK), stopConditions: e.target.value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8) } })} /></Row><Row id="call-success" label="What counts as success"><input id="call-success" className="field" value={d.callPlaybook?.success ?? ''} placeholder="Bring back availability, deposit and a visit time." onChange={e => set({ callPlaybook: { ...(d.callPlaybook ?? DEFAULT_CALL_PLAYBOOK), success: e.target.value } })} /></Row></Box>
        <Box title="It checks in on you first">
          <Toggle on={!!d.checkin} onChange={on => set({ checkin: on ? { time: '08:00', days: [0, 1, 2, 3, 4, 5, 6], about: 'Ask how I’m doing and what I want to get done today.', ring: false } : null })} label="Let it message me without being asked" />
          {d.checkin && <CheckinFields c={d.checkin} set={c => set({ checkin: c })} canRing={!!app.user.phone && !!app.status.telephony.provider} />}
        </Box>
        <Box title="How it behaves">
          <Row id="how" label="Instructions"><textarea id="how" className="field min-h-48 py-2" value={d.instructions} maxLength={4000} required onChange={e => set({ instructions: e.target.value })} /></Row>
          <Row id="hi" label="First thing it says"><textarea id="hi" className="field min-h-20 py-2" value={d.greeting} maxLength={400} required onChange={e => set({ greeting: e.target.value })} /></Row>
          <fieldset className="grid gap-2"><legend className="mb-2 font-semibold">Things to ask it</legend>{[0, 1, 2].map(i => <input key={i} aria-label={`Suggestion ${i + 1}`} className="field" maxLength={120} value={d.prompts[i] ?? ''} onChange={e => set({ prompts: [0, 1, 2].map(n => n === i ? e.target.value : d.prompts[n] ?? '') })} />)}</fieldset>
        </Box>
        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 bg-paper px-4 py-4">{err && <p role="alert" className="w-full text-alert">{err}</p>}<button className="btn-booth min-h-14 flex-1 text-lg" disabled={busy}>Save changes</button><button type="button" className="btn-line min-h-14" onClick={() => app.go('/a/' + id)}>Cancel</button></div>
      </form>
    </div></div>
  )
}
/** The face keeps changing until the agent is ready. */
function Building({ failed, idea, setIdea, retry }: { failed: string; idea: string; setIdea: (s: string) => void; retry?: () => void }) {
  const [face, setFace] = useState<Face>(() => faceFrom(idea)), { go } = useApp()
  useEffect(() => { if (failed || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const t = setInterval(() => setFace(randomFace()), 180); return () => clearInterval(t) }, [failed])
  return <div className="grid h-full place-content-center justify-items-center gap-5 overflow-y-auto p-6 text-center">
    <FaceArt face={face} className="size-48 sm:size-64" />
    {failed ? <><p role="alert" className="max-w-md">{failed}</p>{retry && <form className="grid w-full max-w-md gap-3" onSubmit={e => { e.preventDefault(); retry() }}><label htmlFor="again" className="sr-only">Your idea</label><textarea id="again" className="field min-h-24 py-2" value={idea} maxLength={1000} onChange={e => setIdea(e.target.value)} /><button className="btn-booth">Try again</button></form>}<button className="btn-line" onClick={() => go('/home')}>Go home</button></>
      : <><h1 className="text-4xl font-bold" role="status">{retry ? 'Making your agent' : 'Opening your agent'}</h1>{idea && <p className="max-w-md text-lg text-muted">“{idea}”</p>}</>}
  </div>
}
function CheckinFields({ c, set, canRing }: { c: Checkin; set: (c: Checkin) => void; canRing: boolean }) {
  return <div className="grid gap-4">
    <Row id="at" label="Time (India)"><input id="at" type="time" className="field w-40" value={c.time} required onChange={e => set({ ...c, time: e.target.value })} /></Row>
    <fieldset><legend className="mb-2 font-semibold">Days</legend><div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6, 0].map(n => <Chip key={n} on={c.days.includes(n)} onClick={() => set({ ...c, days: c.days.includes(n) ? c.days.filter(x => x !== n) : [...c.days, n] })}>{DAYS[n]}</Chip>)}</div></fieldset>
    <Row id="about" label="What it should check in on"><input id="about" className="field" value={c.about} maxLength={300} required onChange={e => set({ ...c, about: e.target.value })} /></Row>
    <Toggle on={c.ring} disabled={!canRing} onChange={ring => set({ ...c, ring })} label="Ring my phone too" hint={canRing ? 'It calls your verified number and says its message out loud.' : 'Verify your number with “Call me” in any chat to turn this on.'} />
  </div>
}
const Box = ({ title, children }: { title: string; children: ReactNode }) => <section className="panel grid gap-4 p-5"><h2 className="text-2xl font-bold">{title}</h2>{children}</section>
const Row = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => <div className="grid gap-1.5"><label htmlFor={id} className="font-semibold">{label}</label>{children}</div>
const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => <button type="button" aria-pressed={on} onClick={onClick} className={`btn px-4 ${on ? 'bg-booth text-on-booth' : 'bg-soft text-ink hover:bg-pale'}`}>{children}</button>
export const Toggle = ({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string; disabled?: boolean }) => <label className="flex min-h-11 items-center gap-3"><input type="checkbox" role="switch" className="size-5 shrink-0 accent-booth" checked={on} disabled={disabled} onChange={e => onChange(e.target.checked)} /><span><span className="font-semibold">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span></label>
const Stepper = ({ label, onStep }: { label: string; onStep: (n: number) => void }) => <div className="flex items-center justify-between edge bg-soft"><button type="button" className="btn-icon hover:bg-line" aria-label={`Previous ${label.toLowerCase()}`} onClick={() => onStep(-1)}><ChevronLeft className="size-5" /></button><span className="text-sm font-semibold">{label}</span><button type="button" className="btn-icon hover:bg-line" aria-label={`Next ${label.toLowerCase()}`} onClick={() => onStep(1)}><ChevronRight className="size-5" /></button></div>
