import { config } from '../config.ts'
import { log } from '../log.ts'

export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export type Msg = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string }
export interface ToolSpec { type: 'function'; function: { name: string; description: string; parameters: object } }
interface Opts { messages: Msg[]; tools?: ToolSpec[]; model?: string; effort?: 'none' | 'low' | 'medium' | 'high'; maxTokens?: number; signal?: AbortSignal; onText?: (t: string) => void; schema?: { name: string; schema: object }; temperature?: number }

export class SarvamError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
export function sarvamHeaders(json = true): Record<string, string> {
  if (!config.sarvam.key) throw new SarvamError(0, 'SARVAM_API_KEY is not set. Add it to .env and restart.')
  return { 'api-subscription-key': config.sarvam.key, ...(json ? { 'content-type': 'application/json' } : {}) }
}
export async function sarvamFail(r: Response): Promise<never> {
  const body = (await r.text().catch(() => '')).slice(0, 300)
  log('warn', 'sarvam.error', { status: r.status, body })
  const why: Record<number, string> = { 401: 'Sarvam rejected the API key.', 402: 'The Sarvam account is out of credits.', 403: 'Sarvam rejected the API key.', 429: 'Sarvam rate limit reached. Try again in a moment.', 503: 'Sarvam is overloaded. Try again in a moment.' }
  throw new SarvamError(r.status, why[r.status] ?? `Sarvam returned an error (${r.status}).`)
}
const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(signal.reason) }, { once: true })
})

/** Streams a chat completion. Retries 429/503 before any text has been produced. */
export async function chat(o: Opts): Promise<{ content: string; toolCalls: ToolCall[]; finish: string }> {
  const model = o.model ?? config.sarvam.chatModel
  const body: Record<string, unknown> = { model, messages: o.messages, stream: true, max_tokens: o.maxTokens ?? 2048, temperature: o.temperature ?? 0.4 }
  if (o.tools?.length) { body.tools = o.tools; body.tool_choice = 'auto' }
  // sarvam-105b-conversations has no reasoning setting.
  if (o.effort && !model.includes('conversations')) body.reasoning_effort = o.effort
  if (o.schema) body.response_format = { type: 'json_schema', json_schema: { ...o.schema, strict: true } }

  let r!: Response
  for (let attempt = 0; ; attempt++) {
    const signal = AbortSignal.any([AbortSignal.timeout(60_000), ...(o.signal ? [o.signal] : [])])
    r = await fetch(`${config.sarvam.base}/v2/chat/completions`, { method: 'POST', headers: sarvamHeaders(), body: JSON.stringify(body), signal })
    if (r.ok) break
    if ((r.status === 429 || r.status === 503) && attempt < 2) { await r.body?.cancel(); await wait(500 * 2 ** attempt, o.signal); continue }
    await sarvamFail(r)
  }
  let content = '', finish = 'stop', buf = ''
  const calls: ToolCall[] = []
  const dec = new TextDecoder()
  const handle = (line: string) => {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data || data === '[DONE]') return
    const j = JSON.parse(data)
    if (j.error) throw new SarvamError(502, 'Sarvam failed while generating the reply.')
    const c = j.choices?.[0]
    if (!c) return
    if (c.finish_reason) finish = c.finish_reason
    const d = c.delta ?? c.message ?? {}
    if (d.content) { content += d.content; o.onText?.(d.content) }
    for (const [n, t] of (d.tool_calls ?? []).entries()) {
      const i = t.index ?? n
      const cur = (calls[i] ??= { id: '', type: 'function', function: { name: '', arguments: '' } })
      if (t.id) cur.id = t.id
      if (t.function?.name) cur.function.name = t.function.name
      if (t.function?.arguments) cur.function.arguments += t.function.arguments
    }
  }
  for await (const chunk of r.body!) {
    buf += dec.decode(chunk as Uint8Array, { stream: true })
    let i: number
    while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i).trim()); buf = buf.slice(i + 1) }
  }
  handle(buf.trim())
  const toolCalls = calls.filter(c => c?.function.name)
  toolCalls.forEach((c, i) => { c.id ||= `call_${Date.now()}_${i}` })
  return { content, toolCalls, finish }
}

export async function chatJson<T>(o: Omit<Opts, 'onText' | 'tools'> & { schema: { name: string; schema: object } }): Promise<T> {
  const { content } = await chat({ effort: 'none', temperature: 0, ...o })
  return JSON.parse(content.replace(/^```(?:json)?|```$/g, '').trim()) as T
}
