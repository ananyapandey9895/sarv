import type { CallPlaybook, Checkin, Face, Skill, Tone, Voice } from '../../shared/agent.ts'
export interface Agent { id: string; name: string; short: string; icon: string; description: string; capabilities: string[]; prompts: string[]; notice?: string; face?: Face
  custom?: boolean; mine?: boolean; shared?: boolean; tone?: Tone; greeting?: string; voice?: Voice | null; skills?: Skill[]; instructions?: string; callsYou?: string | null; checkin?: Checkin | null; callPlaybook?: CallPlaybook }
export interface User { id: string; email: string | null; name: string; isGuest: boolean; phone: string | null; hasPin: boolean; prefs: { language?: string } }
export interface Status {
  agents: Agent[]; languages: { id: string; label: string; native: string }[]; retentionDays: number
  helplines: { topic: string; name: string; phone: string; note: string }[]
  services: { sarvam: boolean; googlePlaces: boolean; webSearch: boolean; jobs: boolean; mandi: boolean; whatsapp: string | null; passwordReset: 'email' | 'log' | null }
  /** Outside services, and the settings each still needs. */
  sources: { name: string; for: string; missing: string[] }[]
  telephony: { provider: string; number: string; can: { bridge: boolean; transfer: boolean; record: boolean } } | { provider: null; missing: string[] }
}
export type Card = { type: string; [k: string]: any }
export interface Message { id: string; role: 'user' | 'assistant'; agent_id: string | null; channel: string; content: string; cards: Card[]; feedback?: number | null; created?: string }
export interface Conversation { id: string; agent_id: string; pinned: boolean; title: string; language: string; location: Loc | null; updated: string; messages: Message[]; actions: { id: string; status: string }[] }
export interface Loc { lat: number; lon: number; label: string }
export interface Call { id: string; mode: string; direction: string; to: string | null; name: string | null; conversationId: string | null; status: string; error: string | null; summary: { summary: string; outcome: string; next_steps: string[] } | null; transcript: { who: string; text: string; ai?: boolean; at?: string }[]; contact?: string; recorded?: boolean; code?: string; created: string }
export interface Lead { id: string; name: string; phone: string | null; language: string; why: string; selected: boolean; source: string; address?: string; distanceKm?: number; rating?: number; ratings?: number; hours?: string; url?: string; notes?: string }
export interface Investigation { id: string; goal: string; agentName: string; status: 'draft' | 'researching' | 'ready' | 'running' | 'reporting' | 'completed' | 'failed'; contacts: Lead[]; error: string | null; find: boolean; record: boolean; stopped: boolean; created: string; calls: Call[]
  brief: { requirement: string; about: string; questions: string[]; share: string[]; place: string; listings: { title: string; url: string; site: string; snippet: string; price?: string }[]; notes: string[] } | null
  report: { summary: string; ranked: { contact: string; score: number; verdict: string; findings: string[]; missing: string[] }[]; next: { priority: 'high' | 'medium' | 'low'; title: string; detail: string }[] } | null }
export interface InvestigationRow { id: string; goal: string; requirement?: string; status: Investigation['status']; contacts: number; created: string }

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response
  try { r = await fetch('/api' + path, { method, headers: body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined }) }
  catch { throw new Error('You seem to be offline. Check your connection and try again.') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Please try again.')
  return j
}
export interface Added { id: string; name: string; cut: boolean }
export async function stream(conv: string, text: string, file: string | undefined, onEvent: (e: any) => void, signal: AbortSignal) {
  const r = await fetch(`/api/conversations/${conv}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, file }), signal })
  if (!r.ok || !r.body) throw new Error((await r.json().catch(() => ({}))).error ?? 'The message could not be sent.')
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += value
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) { onEvent(JSON.parse(buf.slice(6, i))); buf = buf.slice(i + 2) }
  }
}
export const prettyPhone = (p: string) => p.replace(/^\+91([6-9]\d{4})(\d{5})$/, '+91 $1 $2').replace(/^\+91([1-5]\d{2})(\d{3})(\d{4})$/, '+91 $1 $2 $3').replace(/^(1800)(\d{3})(\d+)$/, '$1 $2 $3')
export const rupees = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
