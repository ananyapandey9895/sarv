/** Demo mode: the real app on dummy data. No API keys, no real calls, nothing saved to disk. Run with `npm run demo`. */
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import WebSocket, { WebSocketServer } from 'ws'

/** Pauses make typing and ringing look natural. Tests skip them. */
const wait = (ms: number) => new Promise(r => setTimeout(r, process.env.DEMO_FAST ? 0 : ms))
const read = async (r: IncomingMessage) => { const b: Buffer[] = []; for await (const c of r) b.push(c as Buffer); return Buffer.concat(b).toString() }

// ---- Dummy data. Every name and number here is made up.
const HOSPITALS = [
  { name: 'Sunrise Demo Hospital', phone: '+91 120 555 0142', lat: 28.6312, lon: 77.3702, 'addr:full': 'Sector 62, Noida', opening_hours: 'Open 24 hours' },
  { name: 'Lotus Demo Care', phone: '+91 120 555 0187', lat: 28.6391, lon: 77.3581, 'addr:full': 'Sector 63, Noida', opening_hours: 'Open 24 hours' },
]
const GARAGES = [
  { name: 'Speedy Demo Garage', phone: '+91 120 555 0121', lat: 28.6295, lon: 77.3688, 'addr:full': 'Sector 62, Noida', opening_hours: '08:00-21:00' },
  { name: 'Highway Demo Motors', phone: '+91 120 555 0165', lat: 28.6188, lon: 77.3742, 'addr:full': 'Sector 59, Noida', opening_hours: '09:00-20:00' },
]
/** What the person who picks up says, and the summary the user gets. */
const CALLS = {
  hospital: { ask: 'Is emergency open now, and is a doctor available?', says: 'Yes, emergency is open all night, and a doctor is here now.', summary: { summary: 'Emergency is open all night and a doctor is there now.', outcome: 'Open, walk in any time', next_steps: ['Carry a photo ID'] } },
  garage: { ask: 'My car will not start. Can a mechanic come to Sector 62 today?', says: 'Yes, we can send a mechanic in forty minutes. The visit is three hundred rupees.', summary: { summary: 'They can send a mechanic in 40 minutes. The visit costs ₹300.', outcome: 'Mechanic available today', next_steps: ['Call back to confirm the visit'] } },
}
const isGarage = (text: string) => GARAGES.some(g => text.includes(g.name))
const first = () => { const d = new Date(Date.now() + 5.5 * 36e5); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 4, 30)).toISOString() } // 10 am in India
const QUIZ = { topic: 'Photosynthesis', questions: [
  { q: 'Which gas do plants take in for photosynthesis?', options: ['Oxygen', 'Carbon dioxide', 'Nitrogen'], answer: 1, why: 'Plants use carbon dioxide and give out oxygen.' },
  { q: 'Which part of the leaf captures sunlight?', options: ['Chlorophyll', 'Roots', 'Stomata'], answer: 0, why: 'Chlorophyll is the green pigment that absorbs light.' },
] }
/** Each story: what the user asks, who answers, the real tool that runs, and the words that follow. */
const STORIES: { match: RegExp; agent: string; tool: [string, object]; text: string; hint: string }[] = [
  { match: /hospital|doctor|clinic/i, agent: 'health', tool: ['find_places', { category: 'hospital', near: 'Sector 62, Noida' }], text: `**${HOSPITALS[0].name}** is closest and open 24 hours. Want me to call and check?`, hint: 'Find a hospital near me' },
  { match: /mechanic|garage|won.t start|car /i, agent: 'vehicle', tool: ['find_places', { category: 'mechanic', near: 'Sector 62, Noida' }], text: `**${GARAGES[0].name}** is closest. Want me to call and ask if they can come to you?`, hint: 'My car won’t start' },
  { match: /\bemi\b|loan/i, agent: 'finance', tool: ['calculate_emi', { principal: 3e6, annual_rate_percent: 8.5, months: 240 }], text: 'For ₹30 lakh at 8.5% over 20 years, you pay more in interest than you borrow. A shorter term cuts that sharply.', hint: 'EMI on ₹30 lakh at 8.5% for 20 years' },
  { match: /photosynthesis|quiz/i, agent: 'tutor', tool: ['make_quiz', QUIZ], text: 'पौधे **धूप, पानी और कार्बन डाइऑक्साइड** से अपना खाना बनाते हैं, और ऑक्सीजन छोड़ते हैं। अब दो सवाल आज़माइए।', hint: 'Photosynthesis Hindi mein samjhao' },
  { match: /remind|\brent\b/i, agent: 'daily', tool: ['create_reminder', { text: 'Pay rent', due: first() }], text: 'Done. I’ll remind you on the 1st at 10 am.', hint: 'Remind me to pay rent on the 1st at 10 am' },
]
const MENU = `This is demo mode, so I only know a few stories. Try one of these:\n\n${STORIES.map(s => `- ${s.hint}`).join('\n')}`

type Reply = { text?: string; tools?: [string, object][]; json?: object }
function answer(b: any): Reply {
  const schema = b.response_format?.json_schema?.name, last = b.messages.at(-1), system = String(b.messages[0].content)
  const said = String(b.messages.findLast((m: any) => m.role === 'user')?.content ?? '')
  const story = (text: string) => STORIES.find(s => s.match.test(text))
  if (schema === 'route') { const s = story(said.split('Latest message:').at(-1)!); return s ? { json: { agent: s.agent, also: [], reason: 'demo' } } : { text: 'use keywords' } }
  if (schema === 'call_summary') return { json: CALLS[isGarage(said) ? 'garage' : 'hospital'].summary }
  if (/on behalf of a customer/.test(system)) return { text: 'Thank you, I will let them know. Goodbye.', tools: [['end_call', {}]] }
  if (last.role === 'tool') {
    const tool = b.messages.findLast((m: any) => m.tool_calls)?.tool_calls[0].function.name
    if (tool === 'request_call') return { text: 'Ready to call. Shall I go ahead?' }
    return { text: story(said)?.text ?? 'Done.' }
  }
  const target = /call/i.test(said) && [...HOSPITALS, ...GARAGES].find(p => said.includes(p.name))
  if (target) return { tools: [['request_call', { mode: 'ai_task', phone: target.phone, name: target.name, purpose: CALLS[isGarage(target.name) ? 'garage' : 'hospital'].ask, share: [] }]] }
  // An agent only gets its own tools, so a story asked of the wrong one gets the menu.
  const s = story(said), has = (name: string) => b.tools?.some((t: any) => t.function.name === name)
  return s && has(s.tool[0]) ? { tools: [s.tool] } : { text: MENU }
}

const fake = createServer(async (req, res) => {
  const u = new URL(req.url!, 'http://x'), body = await read(req)
  const json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (u.pathname === '/v2/chat/completions') {
    const r = answer(JSON.parse(body)), text = r.json ? JSON.stringify(r.json) : r.text ?? ''
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (delta: object, finish_reason: string | null = null) => res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}\n\n`)
    await wait(250)
    for (let i = 0; i < text.length; i += 4) { send({ content: text.slice(i, i + 4) }); if (!r.json) await wait(28) }
    r.tools?.forEach(([name, args], index) => send({ tool_calls: [{ index, id: 'c' + index, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }))
    send({}, r.tools ? 'tool_calls' : 'stop')
    return res.end('data: [DONE]\n\n')
  }
  if (u.pathname === '/translate') return json({ translated_text: JSON.parse(body).input })
  if (u.pathname.startsWith('/2010-04-01/')) {
    const form = new URLSearchParams(body), token = form.get('Twiml')?.match(/name="token" value="([^"]+)"/)?.[1]
    const call = new URL(form.get('StatusCallback') ?? 'http://x').searchParams.get('call')
    if (token && call) void pretendCall(token, call, form.get('To') ?? '')
    return json({ sid: 'CAdemo' + Date.now() }, 201)
  }
  if (u.pathname === '/overpass') { await wait(500); return json({ elements: (/car_repair/.test(body) ? GARAGES : /hospital|clinic/.test(body) ? HOSPITALS : []).map(({ lat, lon, ...tags }) => ({ type: 'node', lat, lon, tags })) }) }
  if (u.pathname === '/nominatim/search') return json([{ lat: '28.627', lon: '77.365', display_name: u.searchParams.get('q') }])
  if (u.pathname === '/nominatim/reverse') return json({ display_name: 'Sector 62, Noida, Uttar Pradesh, India' })
  json({}, 404)
})
const listeners: WebSocket[] = []
new WebSocketServer({ server: fake }).on('connection', (ws, req) => {
  if (req.url!.startsWith('/speech-to-text-realtime/ws')) { listeners.push(ws); ws.send('{"event":"session.begin"}'); return }
  ws.on('message', d => {
    const m = JSON.parse(d.toString())
    if (m.type === 'text') ws.send(JSON.stringify({ type: 'audio', data: { audio: Buffer.alloc(1600, 0xff).toString('base64') } }))
    if (m.type === 'flush') ws.send(JSON.stringify({ type: 'event', data: { event_type: 'final' } }))
  })
})
await new Promise<void>(r => fake.listen(0, '127.0.0.1', r))
const fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`, wanted = Number(process.env.DEMO_PORT ?? 8788)

// Replaces every real service and ignores .env, so demo mode can never spend money or dial anyone.
Object.assign(process.env, {
  RINGO_NO_DOTENV: '1', SARVAM_API_KEY: 'demo', SARVAM_BASE_URL: fakeUrl, TWILIO_BASE_URL: fakeUrl, EXOTEL_BASE_URL: fakeUrl,
  OVERPASS_URLS: fakeUrl + '/overpass', NOMINATIM_URL: fakeUrl + '/nominatim', PUBLIC_URL: 'http://ringo.test', DATABASE_URL: '', TELEPHONY_PROVIDER: 'twilio',
  TWILIO_ACCOUNT_SID: 'ACdemo', TWILIO_AUTH_TOKEN: 'demo', TWILIO_PHONE_NUMBER: '+15005550006', TWILIO_WHATSAPP_NUMBER: '',
  GOOGLE_PLACES_API_KEY: '', TAVILY_API_KEY: '', ADZUNA_APP_ID: '', ADZUNA_APP_KEY: '', DATA_GOV_IN_API_KEY: '',
})
const { buildApp } = await import('../server/app.ts')
const { setStatus } = await import('../server/telephony/service.ts')
const app = await buildApp('memory://')
await app.listen({ port: wanted, host: '127.0.0.1' })
const port = (app.server.address() as AddressInfo).port
export const base = `http://localhost:${port}`
console.log(`Ringo demo mode (dummy data, no real calls): ${base}`)

/** Plays the phone network and the person who picks up. */
async function pretendCall(token: string, call: string, to: string) {
  const says = CALLS[GARAGES.some(g => g.phone.replace(/ /g, '') === to) ? 'garage' : 'hospital'].says
  await wait(500); await setStatus(call, 'ringing'); await wait(1300)
  const ws = new WebSocket(`ws://127.0.0.1:${port}/telephony/twilio/stream`)
  let spoken = false
  ws.on('open', () => ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZdemo', callSid: 'CAdemo', customParameters: { token } } })))
  ws.on('message', async d => {
    const m = JSON.parse(d.toString())
    if (m.event !== 'mark') return
    await wait(700); ws.send(JSON.stringify(m))
    if (!spoken) { spoken = true; await wait(400); listeners.at(-1)?.send(JSON.stringify({ event: 'transcript.final', text: says, language: 'en-IN' })) }
  })
}
