import { AudioLines, BellRing, Copy, MessageSquare, Pencil, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { TONES } from '../../shared/agent.ts'
import { api, type Agent } from './api'
import { faceOf, FaceArt } from './Face'
import { checkinText, Toggle } from './Studio'
import { useApp, useOpen } from './ui'

/** An agent's own page. Its maker manages it here; anyone else with the link can meet it or make their own version. */
export function AgentPage({ id }: { id: string }) {
  const app = useApp(), open = useOpen(), [a, setA] = useState<Agent | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { api<Agent>('GET', '/agents/' + id).then(setA, e => setErr(e.message)) }, [id])
  if (err) return <div className="grid h-full place-content-center justify-items-center gap-4 p-6 text-center"><p role="alert">{err}</p><button className="btn-booth" onClick={() => app.go('/home')}>Make your own agent</button></div>
  if (!a) return <div className="grid h-full place-content-center" aria-busy="true" aria-label="Loading"><div className="breathe size-32 bg-sunk" /></div>
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f() } catch (e) { app.toast((e as Error).message, 'error') } finally { setBusy(false) } }
  const copyLink = () => navigator.clipboard.writeText(`${location.origin}/a/${id}`).then(() => app.toast('Link copied.'), () => app.toast('Copying was blocked. Copy the address from your browser instead.', 'error'))
  const remix = () => run(async () => { const n = await api<Agent>('POST', `/agents/${id}/remix`); await app.refreshAgents(); app.go(`/a/${n.id}/edit`) })
  const remove = () => { if (confirm(`Delete ${a.name}? Its memory goes too. Your chats stay.`)) void run(async () => { await api('DELETE', '/agents/' + id); await app.refreshAgents(); app.go('/home') }) }
  const checkin = () => run(async () => app.go('/c/' + (await api('POST', `/agents/${id}/checkin`)).conversation))
  return (
    <div className="h-full overflow-y-auto"><div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6">
      <section className="arrive panel grid md:grid-cols-2">
        <FaceArt face={faceOf(a)} look className="aspect-square h-full w-full bg-pale max-md:max-h-80" label={`${a.name}’s face`} />
        <div className="grid content-center gap-5 p-6 sm:p-8">
          <h1 className="text-5xl font-bold sm:text-6xl">{a.name}</h1><p className="text-lg">{a.description}</p>
          <p className="text-xl leading-snug text-link">“{a.greeting}”</p>
          <p className="text-muted">{[TONES[a.tone!].label, ...a.capabilities].join(', ')}</p>
          <div className="flex flex-wrap gap-2"><button className="btn-booth" onClick={() => open(a.id)}><MessageSquare className="size-5" aria-hidden />Chat</button><button className="btn-line" onClick={() => open(a.id, { voice: true })}><AudioLines className="size-5" aria-hidden />Talk</button>
            {a.mine ? <button className="btn-line" onClick={() => app.go(`/a/${id}/edit`)}><Pencil className="size-4" aria-hidden />Edit</button> : <button className="btn-line" disabled={busy} onClick={remix}><Copy className="size-4" aria-hidden />Make my own version</button>}</div>
        </div>
      </section>
      <div className="grid gap-6 md:grid-cols-2 md:items-start">
        <Memories agent={a} />
        {a.mine ? <div className="grid gap-6">
          {a.callPlaybook && <CallPlan playbook={a.callPlaybook} />}
          <section className="panel grid gap-3 p-5"><h2 className="text-2xl font-bold">Check-ins</h2><p>{a.checkin ? `${checkinText(a.checkin)}. ${a.checkin.about}` : `${a.name} waits for you to write first.`}</p><div className="flex flex-wrap gap-2"><button className="btn-line" disabled={busy} onClick={checkin}><BellRing className="size-4" aria-hidden />{busy ? 'One moment' : 'Check in on me now'}</button>{!a.checkin && <button className="btn-line" onClick={() => app.go(`/a/${id}/edit`)}>Set a time</button>}</div></section>
          <section className="panel grid gap-3 p-5"><h2 className="text-2xl font-bold">Share it</h2><Toggle on={a.shared!} disabled={busy} onChange={shared => run(async () => setA(await api('PATCH', '/agents/' + id, { shared })))} label="Anyone with the link can meet it" hint="They can chat with it and copy it, including its instructions. They never see your chats or what it remembers about you." />{a.shared && <div><button className="btn-booth" onClick={copyLink}><Copy className="size-4" aria-hidden />Copy link</button></div>}</section>
          <div><button className="btn-line" disabled={busy} onClick={remove}><Trash2 className="size-4" aria-hidden />Delete {a.name}</button></div>
        </div> : <section className="panel grid gap-3 p-5"><h2 className="text-2xl font-bold">Someone shared this with you</h2><p>Chat with it as it is, or make your own version and change anything: its face, its voice, how it behaves.</p></section>}
      </div>
    </div></div>
  )
}
function CallPlan({ playbook }: { playbook: NonNullable<Agent['callPlaybook']> }) {
  const list = (items: string[]) => items.length ? <ul className="grid gap-1 pl-5 list-disc">{items.map((item, i) => <li key={`${item}-${i}`}>{item}</li>)}</ul> : <p className="text-muted">Not set yet.</p>
  return <section className="panel grid gap-4 p-5"><div><h2 className="text-2xl font-bold">Phone job</h2><p className="text-muted">The plan this Yapper follows when you approve a call.</p></div><div><h3 className="font-bold">Goal</h3><p>{playbook.goal || 'Not set yet.'}</p></div><div><h3 className="font-bold">Questions</h3>{list(playbook.questions)}</div><div><h3 className="font-bold">May share</h3>{list(playbook.share)}</div><div><h3 className="font-bold">Stop conditions</h3>{list(playbook.stopConditions)}</div><div><h3 className="font-bold">Success</h3><p>{playbook.success || 'Not set yet.'}</p></div></section>
}
function Memories({ agent }: { agent: Agent }) {
  const { toast } = useApp(), [list, setList] = useState<{ id: string; text: string }[] | null>(null), [text, setText] = useState('')
  const load = () => api('GET', `/agents/${agent.id}/memories`).then(setList, () => setList([]))
  useEffect(() => { void load() }, [agent.id])
  const add = async () => { if (!text.trim()) return; try { await api('POST', `/agents/${agent.id}/memories`, { text }); setText(''); await load() } catch (e) { toast((e as Error).message, 'error') } }
  return <section className="panel grid gap-3 p-5"><h2 className="text-2xl font-bold">What it knows about you</h2>
    <p className="text-muted">{agent.name} saves things as you chat. Only you can see this list.</p>
    {list && !list.length && <p>Nothing yet. Tell it something about yourself, or add it here.</p>}
    <ul className="grid gap-2">{list?.map(m => <li key={m.id} className="flex items-center justify-between gap-2 border-2 border-line bg-paper py-1 pr-1 pl-4"><span className="min-w-0 break-words">{m.text}</span><button className="btn-icon" aria-label={`Forget: ${m.text}`} onClick={() => { setList(list.filter(x => x !== m)); void api('DELETE', '/memories/' + m.id).catch(e => { toast(e.message, 'error'); void load() }) }}><X className="size-4" /></button></li>)}</ul>
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void add() }}><label htmlFor="fact" className="sr-only">Something it should know</label><input id="fact" className="field min-w-0" value={text} maxLength={200} onChange={e => setText(e.target.value)} placeholder="My birthday is 4 March" /><button className="btn-line" disabled={!text.trim()}>Add</button></form>
  </section>
}
