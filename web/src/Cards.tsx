import { BellPlus, Brain, Check, ExternalLink, MapPin, Navigation, Phone, PhoneCall, PhoneForwarded, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api, prettyPhone, rupees, type Card } from './api'
import { CALL_STATUS, useApp } from './ui'

const Src = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted">Source: {children}</p>
const Out = ({ href, children }: { href: string; children: ReactNode }) => /^https?:/.test(href) ? <a className="btn-line" href={href} target="_blank" rel="noreferrer noopener">{children}</a> : null
const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })

function Place({ c, ask }: { c: Card; ask?: (t: string) => void }) {
  return (
    <article className="panel grid content-start gap-2 p-4">
      <h3 className="text-lg font-bold">{c.name}</h3>
      {c.address && <p className="text-muted">{c.address}</p>}
      <p className="flex flex-wrap gap-x-4">{c.distanceKm != null && <span className="font-semibold">{c.distanceKm} km away</span>}{c.rating && <span>{c.rating} from {c.ratings} ratings</span>}{c.hours && <span>{c.hours}</span>}</p>
      {!c.phone && <p className="text-muted">No phone number listed</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        {c.phone && <a className="btn-booth" href={`tel:${c.phone}`}><Phone className="size-4" aria-hidden />{prettyPhone(c.phone)}</a>}
        {c.phone && ask && <button className="btn-line" onClick={() => ask(`Please call ${c.name} for me.`)}><PhoneForwarded className="size-4" aria-hidden />Call for me</button>}
        <Out href={c.mapsUrl}><MapPin className="size-4" aria-hidden />Map</Out>
        {c.website && <Out href={c.website}><ExternalLink className="size-4" aria-hidden />Website</Out>}
      </div>
      <Src>{c.source}</Src>
    </article>
  )
}
function LinkCard({ c, ask }: { c: Card; ask?: (t: string) => void }) {
  const [img, setImg] = useState(!!c.image && /^https:/.test(c.image))
  return (
    <article className="panel grid content-start overflow-hidden">
      {img && <img src={c.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImg(false)} className="aspect-video w-full object-cover" />}
      <div className="grid gap-2 p-4">
        {c.price && <p className="text-xl font-bold tabular-nums">{c.price} <span className="text-sm font-normal text-muted">{c.priceNote}</span></p>}
        <h3 className="font-bold">{c.title}</h3>
        {c.meta && <p>{c.meta}</p>}
        {c.snippet && <p className="line-clamp-3 text-muted">{c.snippet}</p>}
        {c.phone && <p className="text-sm text-muted">This number was read from the page. Check it before calling.</p>}
        <div className="flex flex-wrap gap-2">{c.phone && <a className="btn-booth" href={`tel:${c.phone}`}><Phone className="size-4" aria-hidden />{prettyPhone(c.phone)}</a>}{c.phone && ask && <button className="btn-line" onClick={() => ask(`Please call ${c.title} on ${c.phone} for me.`)}><PhoneForwarded className="size-4" aria-hidden />Call for me</button>}<Out href={c.url}><ExternalLink className="size-4" aria-hidden />Open on {c.site}</Out></div>
        {c.kind === 'property' && <p className="text-sm text-muted">Confirm price and availability with the lister.</p>}
      </div>
    </article>
  )
}
function Quiz({ c }: { c: Card }) {
  const [a, setA] = useState<Record<number, number>>({})
  const right = c.questions.filter((q: any, i: number) => a[i] === q.answer).length, done = Object.keys(a).length === c.questions.length
  return (
    <section className="panel grid gap-5 p-4">
      <h3 className="text-lg font-bold">Quiz: {c.topic}</h3>
      {c.questions.map((q: any, i: number) => (
        <fieldset key={i} className="grid gap-2"><legend className="mb-2 font-semibold">{i + 1}. {q.q}</legend>
          {q.options.map((o: string, n: number) => {
            const picked = a[i] === n, show = a[i] != null, ok = n === q.answer
            return <button key={n} disabled={show} onClick={() => setA({ ...a, [i]: n })} className={`flex min-h-11 items-center justify-between gap-3 border-3 px-3 py-2 text-left ${show && ok ? 'border-good font-semibold text-good' : show && picked ? 'border-alert text-alert' : 'border-line-strong bg-paper'} ${show ? '' : 'hover:bg-sunk'}`}>{o}{show && ok && <Check className="size-5 shrink-0" aria-label="Correct answer" />}{show && picked && !ok && <X className="size-5 shrink-0" aria-label="Your answer, incorrect" />}</button>
          })}
          {a[i] != null && <p className="text-muted" role="status">{q.why}</p>}
        </fieldset>))}
      {done && <p className="font-bold" role="status">You got {right} of {c.questions.length} right.</p>}
    </section>
  )
}
function Action({ c, status }: { c: Card; status?: string }) {
  const { user, calls, toast, go, status: st } = useApp()
  const [s, setS] = useState(status ?? 'pending'), [busy, setBusy] = useState(false), [callId, setCallId] = useState<string>()
  const call = callId ? calls[callId] : undefined, k = c.call
  const cur = s === 'pending' && status && status !== 'pending' ? status : s
  const what = k.mode === 'bridge' ? 'Your phone rings first, then we connect you to them.' : k.mode === 'transfer' ? 'Moves your current phone call to them.' : 'An AI caller speaks to them for you and sends you a summary. It says it is an AI.'
  const approve = async () => {
    setBusy(true)
    try { const r = await api('POST', `/actions/${c.id}/approve`); setS('approved'); setCallId(r.call?.id); toast(r.message) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <section className="grid panel gap-3 p-4" aria-label="Call request">
      <h3 className="flex items-center gap-2 text-lg font-bold"><PhoneCall className="size-5" aria-hidden />Call {k.name}?</h3>
      <p>{what}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        <dt className="text-muted">Number</dt><dd className="font-semibold tabular-nums">{prettyPhone(k.to)}</dd>
        <dt className="text-muted">From</dt><dd>{k.source}</dd>
        <dt className="text-muted">About</dt><dd>{k.purpose}</dd>
        <dt className="text-muted">Shares</dt><dd>{k.share.length ? <ul>{k.share.map((x: string) => <li key={x}>{x}</li>)}</ul> : 'Nothing about you'}</dd>
      </dl>
      {cur === 'pending' ? (
        !st.telephony.provider ? <><p className="text-muted">Phone calling isn’t connected on this server, but you can dial them yourself.</p><div><a className="btn-booth" href={`tel:${k.to}`}><Phone className="size-4" aria-hidden />Dial it myself</a></div></>
        : user.isGuest ? <div><button className="btn-booth" onClick={() => go('/settings')}>Sign in to call</button></div>
        : <div className="flex flex-wrap gap-2"><button className="btn-booth" disabled={busy} onClick={approve}>{busy ? 'Placing call' : 'Yes, call now'}</button><button className="btn-line" disabled={busy} onClick={() => { setS('cancelled'); void api('POST', `/actions/${c.id}/cancel`) }}>Don’t call</button></div>
      ) : <><p className="font-semibold" role="status">{cur === 'approved' ? (call ? CALL_STATUS[call.status] ?? call.status : 'Approved') + (call?.error ? `. ${call.error}` : '') : cur === 'cancelled' ? 'You chose not to call.' : cur === 'replaced' ? 'Replaced by a newer request.' : 'This request expired. Ask again to call.'}</p>
        {call?.transcript && call.transcript.length > 0 && <dl className="mt-1 grid gap-2 border-t-3 border-line pt-3" aria-label="Live transcript">{call.transcript.map((t, i) => <div key={i} className="grid gap-0.5"><dt className="text-sm font-semibold text-muted">{t.who}</dt><dd>{t.text}</dd></div>)}</dl>}</>}
    </section>
  )
}
const ics = (c: Card) => { const f = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, ''), s = new Date(c.due); return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Yapper//EN', 'BEGIN:VEVENT', `UID:${c.id}@yapper`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(s)}`, `DTEND:${f(new Date(+s + 18e5))}`, `SUMMARY:${String(c.text).replace(/([,;\\])/g, '\\$1').replace(/\n/g, ' ')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')) }

function Remembered({ c }: { c: Card }) {
  const { toast } = useApp(), [gone, setGone] = useState(false)
  return <p className="flex flex-wrap items-center gap-x-3 text-muted"><Brain className="size-5 text-link" aria-hidden /><span>{gone ? 'Forgotten' : 'Will remember'}: <strong className="text-ink">{c.text}</strong></span>{!gone && <button className="min-h-11 font-semibold text-link underline" onClick={() => api('DELETE', '/memories/' + c.id).then(() => setGone(true), e => toast(e.message, 'error'))}>Forget it</button>}</p>
}
function Compare({ c }: { c: Card }) {
  const { go } = useApp()
  return <section className="panel grid gap-3 p-4"><h3 className="flex items-center gap-2 text-lg font-bold"><PhoneCall className="size-5" aria-hidden />Call several and compare</h3><p>{c.goal}</p><p className="text-muted">Nobody is called until you check the list and press call.</p><div><button className="btn-booth" onClick={() => go('/find/' + c.id)}>Review contacts</button></div></section>
}
function One({ c, ask, actions }: { c: Card; ask?: (t: string) => void; actions: Record<string, string> }) {
  switch (c.type) {
    case 'place': return <Place c={c} ask={ask} />
    case 'link': return <LinkCard c={c} ask={ask} />
    case 'compare': return <Compare c={c} />
    case 'quiz': return <Quiz c={c} />
    case 'action': return <Action c={c} status={actions[c.id]} />
    case 'helpline': return <a href={`tel:${c.phone}`} className="flex min-h-16 items-center gap-3 edge bg-alert px-4 py-3 text-on-alert hover:opacity-90"><Phone className="size-6 shrink-0" aria-hidden /><span><span className="block text-xl font-bold tabular-nums">Dial {prettyPhone(c.phone)}</span><span className="block">{c.name}. {c.note}</span></span></a>
    case 'weather': return <section className="panel grid gap-3 p-4"><h3 className="text-lg font-bold">Weather, {c.place}</h3><p>{c.now}</p><ul className="grid gap-1">{c.days.map((d: any) => <li key={d.date} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-4 tabular-nums"><span>{day(d.date)}</span><span>{Math.round(d.min)}° to {Math.round(d.max)}°</span><span className="w-20 text-right text-muted">{d.rainChance ?? 0}% rain</span></li>)}</ul><Src>{c.source}</Src></section>
    case 'route': return <section className="panel grid gap-2 p-4"><p className="text-xl font-bold tabular-nums">{c.km} km, about {c.minutes >= 60 ? `${Math.floor(c.minutes / 60)} h ${c.minutes % 60} min` : `${c.minutes} min`}</p><p>{c.from} to {c.to}</p><p className="text-muted">Driving, without live traffic</p><div><Out href={c.mapsUrl}><Navigation className="size-4" aria-hidden />Directions</Out></div><Src>{c.source}</Src></section>
    case 'emi': return <section className="panel p-4"><p className="text-muted">Monthly EMI</p><p className="text-3xl font-bold tabular-nums">{rupees(c.emi)}</p><dl className="mt-3 grid grid-cols-2 gap-y-1 tabular-nums"><dt className="text-muted">Loan</dt><dd className="text-right">{rupees(c.principal)}</dd><dt className="text-muted">Rate and term</dt><dd className="text-right">{c.rate}% for {c.months} months</dd><dt className="text-muted">Total interest</dt><dd className="text-right">{rupees(c.interest)}</dd><dt className="text-muted">Total you pay</dt><dd className="text-right font-bold">{rupees(c.total)}</dd></dl></section>
    case 'budget': return <section className="panel p-4"><h3 className="mb-2 text-lg font-bold">Monthly budget on {rupees(c.income)}</h3><table className="w-full tabular-nums"><tbody>{c.rows.map((r: any) => <tr key={r.label} className="border-b border-line"><th scope="row" className="py-2 text-left font-normal">{r.label}</th><td className="text-right">{rupees(r.amount)}</td><td className="w-14 text-right text-muted">{Math.round(r.amount / c.income * 100)}%</td></tr>)}<tr><th scope="row" className="py-2 text-left">{c.left < 0 ? 'Over by' : 'Left over'}</th><td className={`text-right font-bold ${c.left < 0 ? 'text-alert' : ''}`}>{rupees(Math.abs(c.left))}</td><td /></tr></tbody></table></section>
    case 'mandi': return <section className="panel overflow-x-auto p-4"><h3 className="mb-2 text-lg font-bold">Mandi prices, ₹ per quintal</h3><table className="w-full tabular-nums"><thead><tr className="border-b border-line-strong text-left"><th className="py-2 pr-3">Market</th><th className="pr-3">Variety</th><th className="pr-3 text-right">Range</th><th className="text-right">Usual</th></tr></thead><tbody>{c.rows.map((r: any, i: number) => <tr key={i} className="border-b border-line"><td className="py-2 pr-3">{r.market}<span className="block text-sm text-muted">{r.date}</span></td><td className="pr-3">{r.variety}</td><td className="pr-3 text-right">{r.min} to {r.max}</td><td className="text-right font-bold">{r.modal}</td></tr>)}</tbody></table><Src>{c.source}</Src></section>
    case 'reminder': return <section className="panel flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">{c.text}</p><p>{new Date(c.due).toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' })}</p></div><a className="btn-line" href={ics(c)} download="reminder.ics"><BellPlus className="size-4" aria-hidden />Add to calendar</a></section>
    case 'memory': return <Remembered c={c} />
    default: return null
  }
}
export function Cards({ cards, ask, actions }: { cards: Card[]; ask?: (t: string) => void; actions: Record<string, string> }) {
  if (!cards.length) return null
  const grid = cards.filter(c => ['place', 'link', 'helpline'].includes(c.type)), rest = cards.filter(c => !grid.includes(c))
  return <div className="grid gap-3">
    {grid.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{grid.map((c, i) => <One key={i} c={c} ask={ask} actions={actions} />)}</div>}
    {rest.map((c, i) => <One key={c.id ?? i} c={c} actions={actions} />)}
  </div>
}
