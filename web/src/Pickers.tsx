import { Languages, LocateFixed, MapPin } from 'lucide-react'
import { useState } from 'react'
import { api, type Conversation, type Loc } from './api'
import { Dialog, useApp } from './ui'

export function LanguagePicker({ value, onChange }: { value: string; onChange: (l: string) => void }) {
  const { status } = useApp()
  return <label className="relative inline-flex items-center text-ink"><Languages className="pointer-events-none absolute left-3 size-4" aria-hidden /><span className="sr-only">Language</span>
    <select value={value} onChange={e => onChange(e.target.value)} className="min-h-11 max-w-44 rounded-lg border border-line-strong bg-raised pr-2 pl-9 font-medium text-ink">
      <option value="auto">Any language</option>{status.languages.map(l => <option key={l.id} value={l.id}>{l.native}</option>)}
    </select></label>
}
/** Location is only read after a tap, and is attached to one conversation at a time. */
export function LocationPicker({ value, conversation, onChange }: { value: Loc | null; conversation?: string; onChange: (l: Loc | null) => void }) {
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const save = async (location: object | null) => {
    setBusy(true); setErr('')
    try {
      const id = conversation ?? (await api<Conversation>('POST', '/conversations', {})).id
      onChange((await api<Conversation>('PATCH', `/conversations/${id}`, { location })).location); setOpen(false)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const gps = () => { setBusy(true); setErr(''); navigator.geolocation.getCurrentPosition(p => save({ lat: p.coords.latitude, lon: p.coords.longitude }), () => { setBusy(false); setErr('Your location isn’t available. Type your area instead.') }, { timeout: 10_000, enableHighAccuracy: true }) }
  return <>
    <button className="btn-line min-w-0 px-3 font-medium" onClick={() => setOpen(true)} aria-label={value ? `Location: ${value.label}. Change` : 'Set location'}><MapPin className="size-4 shrink-0" aria-hidden /><span className="max-w-40 truncate max-sm:sr-only">{value ? value.label.split(',')[0] : 'Set location'}</span></button>
    {open && <Dialog title="Where are you?" onClose={() => setOpen(false)}>
      <p className="mb-4 text-muted">Used to find places near you. It is saved with this conversation only.</p>
      <div className="grid gap-3">
        <button className="btn-booth" disabled={busy} onClick={gps}><LocateFixed className="size-4" aria-hidden />{busy ? 'Finding you' : 'Use my current location'}</button>
        <form className="grid gap-2" onSubmit={e => { e.preventDefault(); if (text.trim().length > 1) void save({ text }) }}>
          <label htmlFor="area" className="font-semibold">Or type an area and city</label>
          <div className="flex gap-2"><input id="area" className="field" value={text} onChange={e => setText(e.target.value)} placeholder="Sector 62, Noida" /><button className="btn-line" disabled={busy}>Save</button></div>
        </form>
        {err && <p role="alert" className="text-alert">{err}</p>}
        {value && <button className="btn-line" disabled={busy} onClick={() => save(null)}>Stop sharing my location</button>}
      </div>
    </Dialog>}
  </>
}
