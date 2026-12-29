/** Local stand-ins that follow the documented Sarvam, Twilio, Exotel and Overpass protocols. */
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import WebSocket, { WebSocketServer } from 'ws'

export type Reply = { text?: string; tools?: [string, object][]; json?: object }
export const state = {
  chat: (_: any): Reply => ({ text: 'ok' }),
  chats: [] as any[], twilio: [] as { path: string; form: URLSearchParams }[], exotel: [] as string[], emails: [] as any[], ttsText: [] as string[], ttsConfig: [] as any[],
  stt: [] as WebSocket[], sttUrls: [] as URL[], ttsDelay: 0,
  searches: [] as any[], hits: [] as object[], page: '', overpass: [] as string[],
}
const read = async (r: IncomingMessage) => { const b: Buffer[] = []; for await (const c of r) b.push(c as Buffer); return Buffer.concat(b).toString() }
const fake = createServer(async (req, res) => {
  const u = new URL(req.url!, 'http://x'), body = await read(req)
  const json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (u.pathname === '/v2/chat/completions') {
    if (req.headers['api-subscription-key'] !== 'test-key') return json({ error: {} }, 403)
    const b = JSON.parse(body); state.chats.push(b)
    const r = state.chat(b)
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (delta: object, finish_reason: string | null = null) => res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}\n\n`)
    const text = r.json ? JSON.stringify(r.json) : r.text ?? ''
    for (let i = 0; i < text.length; i += 7) send({ content: text.slice(i, i + 7) })
    r.tools?.forEach(([name, args], index) => { const a = JSON.stringify(args); send({ tool_calls: [{ index, id: 'c' + index, type: 'function', function: { name, arguments: a.slice(0, 5) } }] }); send({ tool_calls: [{ index, function: { arguments: a.slice(5) } }] }) })
    send({}, r.tools ? 'tool_calls' : 'stop')
    return res.end('data: [DONE]\n\n')
  }
  if (u.pathname === '/translate') return json({ translated_text: '[tr] ' + JSON.parse(body).input })
  if (u.pathname.startsWith('/2010-04-01/')) { state.twilio.push({ path: u.pathname, form: new URLSearchParams(body) }); return json({ sid: 'CA' + state.twilio.length }, 201) }
  if (u.pathname.startsWith('/v1/Accounts/')) { state.exotel.push(body); return json({ Call: { Sid: 'EX' + state.exotel.length } }) }
  if (u.pathname === '/emails') { state.emails.push({ ...JSON.parse(body), auth: req.headers.authorization }); return json({ id: 'em1' }) }
  if (u.pathname === '/search') { state.searches.push(JSON.parse(body)); return json({ results: state.hits }) }
  if (u.pathname === '/extract') return json({ results: [{ raw_content: state.page }] })
  if (u.pathname === '/w/api.php') return json({ query: { pages: [{ index: 1, title: 'Hampi', fullurl: 'https://en.wikipedia.org/wiki/Hampi', extract: 'Hampi is a World Heritage Site.' }] } })
  if (u.pathname === '/v1/latest') return u.searchParams.get('symbols') === 'XXX' ? json({}, 404) : json({ date: '2026-12-28', rates: { INR: 90 } })
  if (u.pathname === '/overpass') state.overpass.push(decodeURIComponent(body.replace(/\+/g, ' ')))
  if (u.pathname === '/overpass' && /cobbler/.test(state.overpass.at(-1)!)) return json({ elements: /"name"~/.test(state.overpass.at(-1)!) ? [{ type: 'node', lat: 28.63, lon: 77.37, tags: { name: 'City Cobbler', shop: 'shoe_repair', phone: '9811100001' } }] : [] })
  if (u.pathname === '/overpass') return json({ elements: [
    { type: 'node', lat: 28.63, lon: 77.37, tags: { name: 'Test City Hospital', phone: '+91 120 240 0222', 'addr:full': 'Sector 62, Noida' } },
    { type: 'node', lat: 28.7, lon: 77.4, tags: { name: 'Far Hospital' } }] })
  if (u.pathname === '/nominatim/search') return json([{ lat: '28.62', lon: '77.36', display_name: 'Sector 62, Noida, Uttar Pradesh, India' }])
  if (u.pathname === '/nominatim/reverse') return json({ display_name: 'Sector 62, Noida, Uttar Pradesh, India' })
  json({}, 404)
})
const wss = new WebSocketServer({ server: fake })
wss.on('connection', (ws, req) => {
  const u = new URL(req.url!, 'http://x')
  if (u.pathname === '/speech-to-text-realtime/ws') { state.stt.push(ws); state.sttUrls.push(u); ws.send('{"event":"session.begin"}'); return }
  ws.on('message', d => {
    const m = JSON.parse(d.toString())
    if (m.type === 'config') state.ttsConfig.push(m.data)
    if (m.type === 'text') { state.ttsText.push(m.data.text); ws.send(JSON.stringify({ type: 'audio', data: { audio: Buffer.alloc(1700, 1).toString('base64') } })) }
    if (m.type === 'flush') setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'event', data: { event_type: 'final' } })), state.ttsDelay)
  })
})
await new Promise<void>(r => fake.listen(0, '127.0.0.1', r))
export const fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`

Object.assign(process.env, {
  NO_DOTENV: '1', LOG_SILENT: '1', SARVAM_API_KEY: 'test-key', SARVAM_BASE_URL: fakeUrl, TWILIO_BASE_URL: fakeUrl, EXOTEL_BASE_URL: fakeUrl,
  OVERPASS_URLS: fakeUrl + '/overpass', NOMINATIM_URL: fakeUrl + '/nominatim', TAVILY_BASE_URL: fakeUrl, WIKIPEDIA_URL: fakeUrl, EXCHANGE_RATE_URL: fakeUrl, PUBLIC_URL: 'http://yapper.test', TELEPHONY_PROVIDER: process.env.TELEPHONY_PROVIDER ?? 'twilio',
  RESEND_API_KEY: 'mail-key', RESEND_BASE_URL: fakeUrl, EMAIL_FROM: 'Yapper <hello@yapper.test>',
  TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'secret', TWILIO_PHONE_NUMBER: '+15005550006', TWILIO_WHATSAPP_NUMBER: '+15005550007',
  EXOTEL_ACCOUNT_SID: 'ex', EXOTEL_API_KEY: 'k', EXOTEL_API_TOKEN: 't', EXOTEL_PHONE_NUMBER: '08012345678', EXOTEL_STREAM_SECRET: 'a-long-stream-secret', MAX_TURNS_PER_MINUTE: '200', GOOGLE_PLACES_API_KEY: '', TAVILY_API_KEY: '',
})
const { buildApp } = await import('../server/app.ts')
export const app = await buildApp('memory://')
await app.listen({ port: 0, host: '127.0.0.1' })
export const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
export const db = await import('../server/db.ts')

export async function until<T>(f: () => T | Promise<T>, what = 'condition', ms = 4000): Promise<NonNullable<T>> {
  const end = Date.now() + ms
  for (;;) { const v = await f(); if (v) return v as NonNullable<T>; if (Date.now() > end) throw new Error('Timed out waiting for ' + what); await new Promise(r => setTimeout(r, 15)) }
}
export class Client {
  cookie = ''
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie: this.cookie, ...headers }, body: body ? JSON.stringify(body) : undefined })
    const c = r.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0]
    const text = await r.text()
    return { status: r.status, data: (() => { try { return JSON.parse(text) } catch { return text } })() as any }
  }
  static async guest() { const c = new Client(); await c.req('POST', '/api/session'); return c }
  static async member(email: string) { const c = await Client.guest(); await c.req('POST', '/api/register', { email, password: 'password123', name: 'Asha' }); return c }
  async conv(o: object = {}) { return (await this.req('POST', '/api/conversations', o)).data.id as string }
  async say(conv: string, text: string) {
    const r = await this.req('POST', `/api/conversations/${conv}/messages`, { text })
    const events = String(r.data).split('\n\n').filter(Boolean).map(l => JSON.parse(l.slice(6)))
    return { events, text: events.filter(e => e.type === 'text').map(e => e.text).join(''), cards: events.filter(e => e.type === 'card').map(e => e.card), agent: events.findLast(e => e.type === 'agent')?.agent }
  }
}
/** Plays Twilio's side of a media stream. */
export class PhoneLine {
  ws: WebSocket; got: any[] = []; closed = false; autoMark = true
  constructor(token: string, callSid = 'CAx') {
    this.ws = new WebSocket(base.replace('http', 'ws') + '/telephony/twilio/stream')
    this.ws.on('open', () => { this.send({ event: 'connected' }); this.send({ event: 'start', start: { streamSid: 'MZ1', callSid, customParameters: { token } } }) })
    this.ws.on('message', d => { const m = JSON.parse(d.toString()); this.got.push(m); if (m.event === 'mark' && this.autoMark) this.send(m) })
    this.ws.on('close', () => { this.closed = true })
  }
  send(o: object) { this.ws.send(JSON.stringify(o)) }
  dial(d: string) { for (const digit of d) this.send({ event: 'dtmf', dtmf: { digit } }) }
}
export const hear = (text: string, language = 'en-IN') => state.stt.at(-1)!.send(JSON.stringify({ event: 'transcript.final', text, language }))
export const hearPartial = (text: string) => state.stt.at(-1)!.send(JSON.stringify({ event: 'transcript.partial', text }))
export const isRouter = (b: any) => b.response_format?.json_schema?.name === 'route'
export const isSummary = (b: any) => b.response_format?.json_schema?.name === 'call_summary'
export const lastRole = (b: any) => b.messages.at(-1).role
export const summary = { json: { summary: 'They said the clinic is open.', outcome: 'Open until 6 pm', next_steps: ['Visit before 6'] } }
