import cookie from '@fastify/cookie'
import formbody from '@fastify/formbody'
import multipart from '@fastify/multipart'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import Fastify from 'fastify'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { agentFor, claimCheckins } from './agents/custom.ts'
import './agents/definitions.ts'
import './integrations/load.ts'
import { COOKIE, sha, userFromToken, type User } from './auth.ts'
import { subscribe } from './bus.ts'
import { config } from './config.ts'
import { initDb, one, q, sweep } from './db.ts'
import { investigationJobs } from './investigate.ts'
import { errText, log } from './log.ts'
import { checkIn, getConversation, replyLanguage } from './orchestrator/engine.ts'
import { apiRoutes } from './routes/api.ts'
import { exotelStream, telephonyRoutes, twilioStream } from './routes/telephony.ts'
import { callMe, conversationTurn } from './telephony/service.ts'
import { notify } from './bus.ts'
import { VoiceSession } from './voice/session.ts'

const GATE_HTML = `<!doctype html><html lang=en><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"><title>Yapper · private preview</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:14px;background:#f5f2e8;color:#292631;font:16px/1.5 system-ui,-apple-system,sans-serif;padding:24px;text-align:center}form{display:grid;gap:10px;min-width:min(320px,82vw)}input{padding:12px;border:3px solid #292631;background:#fffdf5;font:inherit}button{padding:12px;border:0;background:#3d7d57;color:#fff;font:700 16px system-ui;cursor:pointer}h1{font-size:30px;margin:0}p{margin:0;color:#514d58}#e{color:#c2272d;min-height:20px;font-weight:600}</style></head><body><h1>Yapper</h1><p>Private preview. Enter the access code to continue.</p><form onsubmit="return go(event)"><input id=u placeholder=Username autocomplete=username autofocus><input id=p type=password placeholder=Password autocomplete=current-password><button>Enter</button><div id=e></div></form><script>async function go(ev){ev.preventDefault();const r=await fetch('/gate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:u.value,pass:p.value})});if(r.ok){location.replace('/')}else{document.getElementById('e').textContent='Wrong username or password.'}return false}</script></body></html>`

export async function buildApp(dbDir?: string) {
  await initDb(dbDir)
  const app = Fastify({ logger: false, bodyLimit: 1_000_000, trustProxy: ['loopback', 'linklocal', 'uniquelocal'] }) // Hosting services put their proxy on a private address.
  await app.register(cookie)
  await app.register(formbody)
  await app.register(multipart, { limits: { fileSize: 5_000_000, files: 1 } })
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute', allowList: r => !r.url.startsWith('/api/'),
    // Per session, so people sharing one Wi-Fi address don't share a limit. Sign-in stays per address to slow password guessing.
    keyGenerator: r => { const c = r.cookies[COOKIE]; return c && !/^\/api\/(login|register|session|forgot|reset)/.test(r.url) ? sha(c) : r.ip } })
  const sameOrigin = (origin?: string, host?: string) => { if (!origin) return true; try { return new URL(origin).host === host || origin === config.publicUrl || (!config.publicUrl && /^http:\/\/localhost:5173$/.test(origin)) } catch { return false } }
  app.addHook('onRequest', async (r, rep) => {
    rep.header('x-content-type-options', 'nosniff').header('referrer-policy', 'strict-origin-when-cross-origin').header('x-frame-options', 'DENY').header('permissions-policy', 'microphone=(self), geolocation=(self), camera=()')
    if (r.method !== 'GET' && r.url.startsWith('/api/') && !sameOrigin(r.headers.origin, r.headers.host)) return rep.code(403).send({ error: 'Request blocked.' })
  })
  // Optional private-preview gate: when ACCESS_USER/ACCESS_PASS are set, the whole site is locked behind one shared login.
  const gateTok = config.access.user && config.access.pass ? sha(`${config.access.user}:${config.access.pass}`) : ''
  if (gateTok) {
    app.post('/gate', async (r, rep) => {
      const b = (r.body ?? {}) as { user?: string; pass?: string }
      if (b.user === config.access.user && b.pass === config.access.pass) return rep.setCookie('gate', gateTok, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 2_592_000, secure: !!config.publicUrl }).send({ ok: true })
      return rep.code(401).send({ error: 'Wrong username or password.' })
    })
    app.addHook('onRequest', async (r, rep) => {
      if (r.url === '/gate' || r.url === '/healthz' || r.cookies.gate === gateTok) return
      if (r.method !== 'GET' || r.url.startsWith('/api/') || r.url.startsWith('/telephony/')) return rep.code(401).send({ error: 'This is a private preview. Enter the access code to continue.' })
      return rep.type('text/html').send(GATE_HTML)
    })
  }
  apiRoutes(app)
  telephonyRoutes(app)
  investigationJobs(app)
  app.get('/healthz', async () => ({ ok: true }))
  const dist = resolve('web/dist')
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist })
    app.setNotFoundHandler((r, rep) => r.method === 'GET' && !r.url.startsWith('/api/') ? rep.sendFile('index.html') : rep.code(404).send({ error: 'Not found.' }))
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 })
  app.server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url!, 'http://x'), path = url.pathname
      const open = (f: (ws: WebSocket) => void) => wss.handleUpgrade(req, socket, head, ws => { ws.on('error', e => log('warn', 'ws', { e: errText(e) })); f(ws) })
      if (path === '/telephony/twilio/stream') return open(twilioStream)
      if (path.startsWith('/telephony/exotel/stream/')) return open(ws => exotelStream(ws, path.split('/').pop()!))
      const cookies = app.parseCookie(req.headers.cookie ?? '')
      if (gateTok && cookies.gate !== gateTok) return socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n')
      const user = sameOrigin(req.headers.origin, req.headers.host) ? await userFromToken(cookies[COOKIE]) : undefined
      if (user && path === '/ws/events') return open(ws => { const off = subscribe(user.id, e => ws.readyState === ws.OPEN && ws.send(JSON.stringify(e))); const t = setInterval(() => ws.ping(), 30_000); ws.on('close', () => { off(); clearInterval(t) }) })
      if (user && path === '/ws/voice') {
        const conv = await getConversation(url.searchParams.get('conversation') ?? '', user.id)
        const speaker = conv && (await agentFor(conv.agent_id, user.id))?.custom?.voice
        if (conv) return open(ws => browserVoice(ws, user, conv, speaker ?? undefined))
      }
      socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n')
    } catch (e) { log('warn', 'upgrade', { e: errText(e) }); socket.destroy() }
  })
  const jobs = [setInterval(() => void sweep().catch(e => log('error', 'sweep', { e: errText(e) })), 36e5), setInterval(() => void due().catch(() => {}), 15_000), setInterval(() => void checkins().catch(e => log('error', 'checkins', { e: errText(e) })), 20_000)]
  app.addHook('onClose', async () => { jobs.forEach(clearInterval); wss.clients.forEach(c => c.terminate()) })
  return app
}
async function due() {
  for (const r of await q(`select * from reminders where not done and due<=now() and due>now()-interval '1 day'`)) notify(r.user_id, { type: 'reminder', reminder: { id: r.id, text: r.text, due: r.due } })
}

/** Agents that were asked to check in do so now. The phone only rings if the maker turned that on. */
export async function checkins(at?: number) {
  for (const a of await claimCheckins(at)) {
    try {
      const user = await one<User>('select * from users where id=$1', [a.user_id])
      if (!user) continue
      const { conv, text } = await checkIn(a, user)
      notify(user.id, { type: 'checkin', agent: a.id, conversation: conv.id, text })
      notify(user.id, { type: 'conversation', id: conv.id })
      if (a.checkin?.ring && user.phone) await callMe(user, conv, undefined, text)
    } catch (e) { log('warn', 'checkin.failed', { agent: a.id, e: errText(e) }) }
  }
}

/** Browser voice: 16 kHz PCM up, 24 kHz PCM down, JSON events alongside. */
function browserVoice(ws: WebSocket, user: any, conv: any, speaker?: string) {
  const event = (e: object) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(e)) }
  if (!config.sarvam.key) { event({ type: 'error', message: 'Voice needs a Sarvam API key on the server.' }); return ws.close() }
  let last = Date.now()
  const s = new VoiceSession({
    transport: { audio: b => { if (ws.readyState === ws.OPEN) ws.send(Buffer.from(b, 'base64')) }, clear: () => event({ type: 'clear' }), mark: id => event({ type: 'mark', id }), close: () => { clearInterval(idle); ws.close() }, event },
    stt: { encoding: 'linear16', rate: 16000 }, tts: { codec: 'linear16', rate: 24000 }, speaker: () => speaker, language: conv.language, replyLanguage: (t, l) => replyLanguage(conv, t, l),
    onUtterance: async (text, stt, turn) => { last = Date.now(); await conversationTurn({ user, conv, text, stt, channel: 'voice', turn, onEvent: e => event({ type: 'turn', event: e }) }) },
  })
  const idle = setInterval(() => { if (Date.now() - last > 5 * 60_000) { event({ type: 'error', message: 'Voice ended after 5 minutes without speech.' }); s.close() } }, 15_000)
  ws.on('message', (d, bin) => {
    if (bin) return s.audio((d as Buffer).toString('base64'))
    const m = JSON.parse(d.toString())
    if (m.type === 'played') s.played(String(m.id)); else if (m.type === 'interrupt') s.interrupt(); else if (m.type === 'stop') s.close()
  })
  ws.on('close', () => s.close())
  s.start()
  event({ type: 'state', state: 'listening' })
}
