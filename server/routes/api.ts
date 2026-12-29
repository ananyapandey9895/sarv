import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { BRAND } from '../../shared/brand.ts'
import { addMemory, agentBody, agentFor, agentsOf, createAgent, customRow, deleteAgent, draftAgent, isCustom, memories, ownRow, publicAgent, remix, updateAgent } from '../agents/custom.ts'
import { allAgents, getAgent } from '../agents/registry.ts'
import { checkSecret, COOKIE, createGuest, createSession, hashSecret, moveGuest, publicUser, sha, token, userFromToken, type User } from '../auth.ts'
import { config } from '../config.ts'
import { id, one, q } from '../db.ts'
import { resetBy, sendReset } from '../email.ts'
import { readFile } from '../files/extract.ts'
import { callable, callsOf, canRecord, launch, MAX_LEADS, publicInvestigation, removeInvestigation, removeRecordings, research, stop, writeReport, type Investigation } from '../investigate.ts'
import { errText, log } from '../log.ts'
import { checkIn, getConversation, newConversation, runTurn } from '../orchestrator/engine.ts'
import { HELPLINES } from '../orchestrator/safety.ts'
import { isLangId, LANGS } from '../sarvam/languages.ts'
import { SarvamError } from '../sarvam/llm.ts'
import { transcribe, translate, tts } from '../sarvam/speech.ts'
import { fetchRecording, missingTelephony, provider, whatsappReady } from '../telephony/providers.ts'
import { callMe, executeAction, publicCall, type CallRow } from '../telephony/service.ts'
import { geocode, reverse } from '../tools/geo.ts'
import { sources } from '../tools/registry.ts'
import type { CallRequest } from '../types.ts'

class HttpError extends Error { statusCode: number; constructor(c: number, m: string) { super(m); this.statusCode = c } }
export async function requireUser(r: FastifyRequest): Promise<User> {
  const u = await userFromToken(r.cookies[COOKIE])
  if (!u) throw new HttpError(401, 'Your session has ended. Reload the page.')
  return u
}
/** Placing real phone calls needs a real account, not an anonymous guest session. */
export async function requireAccount(r: FastifyRequest): Promise<User> {
  const u = await requireUser(r)
  if (u.is_guest) throw new HttpError(401, 'Create a free account or sign in to make calls.')
  return u
}
const body = <S extends z.ZodType>(s: S, r: FastifyRequest): z.infer<S> => {
  const p = s.safeParse(r.body ?? {})
  if (!p.success) throw new HttpError(400, p.error.issues[0].message)
  return p.data
}
/** Must not return the reply: it is awaitable and only settles once the response is sent. */
const setCookie = async (rep: FastifyReply, userId: string): Promise<void> => { rep.setCookie(COOKIE, await createSession(userId), { httpOnly: true, sameSite: 'lax', secure: config.publicUrl.startsWith('https') && rep.request.hostname !== 'localhost' && !rep.request.hostname.startsWith('127.'), path: '/', maxAge: 30 * 86400 }) }
const own = async (r: FastifyRequest, u: User) => { const c = await getConversation((r.params as any).id, u.id); if (!c) throw new HttpError(404, 'Conversation not found.'); return c }
const tight = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }
const paid = { config: { rateLimit: { max: config.limits.turnsPerMinute, timeWindow: '1 minute' } } }

export function apiRoutes(app: FastifyInstance) {
  app.get('/api/status', async () => {
    const p = provider()
    return {
      agents: allAgents().map(({ keywords: _k, instructions: _i, tools: _t, ...a }) => a),
      languages: LANGS.map(({ id, label, native }) => ({ id, label, native })), helplines: HELPLINES,
      services: { sarvam: !!config.sarvam.key, googlePlaces: !!config.googleKey, webSearch: !!config.tavilyKey, jobs: !!(config.adzuna.id && config.adzuna.key), mandi: !!config.dataGovKey, passwordReset: resetBy(), whatsapp: whatsappReady() ? config.twilio.whatsapp.replace('whatsapp:', '') : null },
      sources: sources(),
      telephony: p ? { provider: p.name, number: p.number, can: p.can } : { provider: null, missing: missingTelephony() }, retentionDays: config.retentionDays,
    }
  })

  // ---- accounts
  app.post('/api/session', async (r, rep) => {
    let u = await userFromToken(r.cookies[COOKIE])
    if (!u) { u = await createGuest(); await setCookie(rep, u.id) }
    return publicUser(u)
  })
  const creds = z.object({ email: z.email('Enter a valid email address.').transform(s => s.toLowerCase()), password: z.string().min(8, 'Use at least 8 characters for the password.').max(200), name: z.string().trim().max(60).optional() })
  app.post('/api/register', tight, async (r, rep) => {
    const b = body(creds, r), u = await requireUser(r)
    if (!u.is_guest) throw new HttpError(400, 'You are already signed in.')
    if (await one('select 1 from users where email=$1', [b.email])) throw new HttpError(409, 'An account with this email already exists. Sign in instead.')
    const n = (await one<User>('update users set email=$2,pass_hash=$3,name=$4,is_guest=false where id=$1 returning *', [u.id, b.email, await hashSecret(b.password), b.name || b.email.split('@')[0]]))!
    await q('delete from sessions where token_hash=$1', [sha(r.cookies[COOKIE]!)])
    await setCookie(rep, n.id)
    return publicUser(n)
  })
  app.post('/api/login', tight, async (r, rep) => {
    const b = body(creds, r)
    const u = await one<User & { pass_hash: string }>('select * from users where email=$1', [b.email])
    if (!await checkSecret(b.password, u?.pass_hash ?? null) || !u) throw new HttpError(401, 'The email or password is incorrect.')
    const g = await userFromToken(r.cookies[COOKIE])
    if (g?.is_guest) await moveGuest(g.id, u.id)
    await setCookie(rep, u.id)
    return publicUser(u)
  })
  app.post('/api/forgot', tight, async r => {
    const { email } = body(creds.pick({ email: true }), r)
    if (!resetBy()) throw new HttpError(503, 'Password reset isn’t set up on this server yet.')
    const u = await one<User>('select * from users where email=$1', [email])
    // The answer and its timing are the same either way, so this can't be used to find out who has an account.
    if (u) void (async () => {
      if ((await q(`select 1 from resets where user_id=$1 and created > now() - interval '1 hour'`, [u.id])).length >= 3) return
      const t = token()
      await q(`insert into resets(token_hash,user_id,expires) values($1,$2,now() + interval '30 minutes')`, [sha(t), u.id])
      await sendReset(email, t)
    })().catch(e => log('error', 'reset.failed', { e: errText(e) }))
    return { ok: true }
  })
  app.post('/api/reset', tight, async (r, rep) => {
    const b = body(z.object({ token: z.string().max(100), password: creds.shape.password }), r)
    const hash = await hashSecret(b.password)
    // Deleting the link is what claims it, so it can only ever work once.
    const used = await one<{ user_id: string }>('delete from resets where token_hash=$1 and expires>now() returning user_id', [sha(b.token)])
    if (!used) throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.')
    const u = (await one<User>('update users set pass_hash=$2 where id=$1 returning *', [used.user_id, hash]))!
    const g = await userFromToken(r.cookies[COOKIE])
    if (g?.is_guest) await moveGuest(g.id, u.id)
    await q('delete from resets where user_id=$1', [u.id])
    await q('delete from sessions where user_id=$1', [u.id])
    await setCookie(rep, u.id)
    return publicUser(u)
  })
  app.post('/api/logout', async (r, rep) => { if (r.cookies[COOKIE]) await q('delete from sessions where token_hash=$1', [sha(r.cookies[COOKIE])]); rep.clearCookie(COOKIE, { path: '/' }); return { ok: true } })
  app.patch('/api/me', tight, async r => {
    const u = await requireUser(r)
    const b = body(z.object({ name: z.string().trim().min(1).max(60).optional(), pin: z.string().regex(/^\d{4}$/, 'The PIN must be 4 digits.').optional(), language: z.string().refine(isLangId).optional() }), r)
    if (b.pin && !u.phone) throw new HttpError(400, 'Verify your phone with "Call me" before setting a PIN.')
    const n = await one<User>('update users set name=coalesce($2,name), pin_hash=coalesce($3,pin_hash), prefs=prefs || $4::jsonb where id=$1 returning *', [u.id, b.name ?? null, b.pin ? await hashSecret(b.pin) : null, JSON.stringify(b.language ? { language: b.language } : {})])
    return publicUser(n!)
  })
  app.delete('/api/me', tight, async (r, rep) => { const u = await requireUser(r); await removeRecordings(u.id); await q('delete from users where id=$1', [u.id]); rep.clearCookie(COOKIE, { path: '/' }); return { ok: true } })

  // ---- agents people make
  const agentId = (r: FastifyRequest) => String((r.params as any).id)
  const visible = async (r: FastifyRequest, u: User) => { const a = await customRow(agentId(r), u.id); if (!a) throw new HttpError(404, 'This agent doesn’t exist, or isn’t shared any more.'); return a }
  const mine = async (r: FastifyRequest, u: User) => { const a = await ownRow(agentId(r), u.id); if (!a) throw new HttpError(404, 'Agent not found.'); return a }
  const limit = (e: unknown): never => { throw new HttpError(400, errText(e)) }
  app.get('/api/agents', async r => { const u = await requireUser(r); return (await agentsOf(u.id)).map(a => publicAgent(a, u.id)) })
  app.post('/api/agents/draft', paid, async r => { await requireUser(r); const b = body(z.object({ idea: z.string().trim().min(3, 'Say a little more about the agent you want.').max(1000), language: z.string().default('auto'), current: agentBody.optional() }), r); return draftAgent(b.idea, b.current, b.language) })
  app.post('/api/agents', paid, async r => { const u = await requireUser(r); return publicAgent(await createAgent(u.id, body(agentBody, r)).catch(limit), u.id) })
  app.get('/api/agents/:id', async r => { const u = await requireUser(r); return publicAgent(await visible(r, u), u.id) })
  app.put('/api/agents/:id', async r => { const u = await requireUser(r); await mine(r, u); return publicAgent((await updateAgent(agentId(r), u.id, body(agentBody, r)))!, u.id) })
  app.patch('/api/agents/:id', async r => { const u = await requireUser(r), b = body(z.object({ shared: z.boolean() }), r); await mine(r, u); await q('update agents set shared=$2 where id=$1', [agentId(r), b.shared]); return publicAgent(await mine(r, u), u.id) })
  app.delete('/api/agents/:id', async r => { const u = await requireUser(r); if (!await deleteAgent(agentId(r), u.id)) throw new HttpError(404, 'Agent not found.'); return { ok: true } })
  app.post('/api/agents/:id/remix', paid, async r => { const u = await requireUser(r); return publicAgent(await remix(await visible(r, u), u.id).catch(limit), u.id) })
  app.post('/api/agents/:id/checkin', paid, async r => { const u = await requireUser(r), x = await checkIn(await mine(r, u), u); return { conversation: x.conv.id } })
  app.get('/api/agents/:id/memories', async r => { const u = await requireUser(r); return memories(agentId(r), u.id) })
  app.post('/api/agents/:id/memories', async r => { const u = await requireUser(r), b = body(z.object({ text: z.string().trim().min(3, 'Write a little more.').max(200) }), r); await visible(r, u); return addMemory(agentId(r), u.id, b.text) })
  app.delete('/api/memories/:id', async r => { const u = await requireUser(r); await q('delete from memories where id=$1 and user_id=$2', [agentId(r), u.id]); return { ok: true } })

  // ---- conversations
  app.get('/api/conversations', async r => { const u = await requireUser(r); return q('select id,agent_id,pinned,title,language,updated from conversations where user_id=$1 and exists(select 1 from messages m where m.conversation_id=conversations.id) order by updated desc limit 60', [u.id]) })
  app.post('/api/conversations', async r => {
    const u = await requireUser(r), b = body(z.object({ agent: z.string().optional(), language: z.string().refine(isLangId).optional() }), r)
    const custom = b.agent && isCustom(b.agent) ? await customRow(b.agent, u.id) : undefined
    if (b.agent && b.agent !== 'auto' && !custom && !getAgent(b.agent)) throw new HttpError(400, 'That agent is not available.')
    return newConversation(u.id, { ...b, custom })
  })
  app.get('/api/conversations/:id', async r => {
    const u = await requireUser(r), c = await own(r, u)
    const messages = await q('select id,role,agent_id,channel,content,cards,feedback,created from messages where conversation_id=$1 order by seq', [c.id])
    const actions = await q(`select id, case when status='pending' and expires<now() then 'expired' else status end as status from actions where conversation_id=$1`, [c.id])
    return { ...c, messages, actions }
  })
  app.patch('/api/conversations/:id', async r => {
    const u = await requireUser(r), c = await own(r, u)
    const b = body(z.object({ language: z.string().refine(isLangId).optional(), location: z.union([z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }), z.object({ text: z.string().min(2).max(120) }), z.null()]).optional() }), r)
    if (b.language) await q('update conversations set language=$2 where id=$1', [c.id, b.language])
    if (b.location !== undefined) {
      const l = b.location === null ? null : 'text' in b.location ? await geocode(b.location.text) : { ...b.location, label: await reverse(b.location.lat, b.location.lon).catch(() => 'Current location') }
      if (b.location && !l) throw new HttpError(404, 'That place was not found. Try adding the city.')
      await q('update conversations set location=$2 where id=$1', [c.id, l ? JSON.stringify(l) : null])
    }
    return own(r, u)
  })
  app.delete('/api/conversations/:id', async r => { const u = await requireUser(r), c = await own(r, u); await q('delete from calls where conversation_id=$1', [c.id]); await q('delete from conversations where id=$1', [c.id]); return { ok: true } })

  // ---- find and call: research first, then the user picks who is called
  const investigation = async (r: FastifyRequest, u: User) => { const x = await one<Investigation>('select * from investigations where id=$1 and user_id=$2', [String((r.params as any).id), u.id]); if (!x) throw new HttpError(404, 'This search doesn’t exist any more.'); return x }
  const shown = async (x: { id: string }) => publicInvestigation((await one<Investigation>('select * from investigations where id=$1', [x.id]))!, await callsOf(x.id))
  const goal = z.string().trim().min(8, 'Say a little more about what you need.').max(4000), agentName = z.string().trim().min(1, 'Give your caller a name.').max(40)
  const placeOf = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), label: z.string().max(200) }).nullable()
  app.get('/api/investigations', async r => { const u = await requireUser(r); return (await q<Investigation>('select * from investigations where user_id=$1 order by updated desc limit 50', [u.id])).map(x => ({ id: x.id, goal: x.goal, requirement: x.brief?.requirement, status: x.status, contacts: x.candidates.filter(c => c.selected).length, created: x.created })) })
  app.post('/api/investigations', paid, async r => {
    const u = await requireUser(r), b = body(z.object({ goal, agentName: agentName.default(BRAND), language: z.string().refine(isLangId).default('auto'), maxCalls: z.number().int().min(1).max(10).default(5), find: z.boolean().default(true), record: z.boolean().default(false), location: placeOf.default(null) }), r)
    return shown((await one<Investigation>(`insert into investigations(id,user_id,goal,agent_name,language,max_calls,find,record,location) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`, [id(), u.id, b.goal, b.agentName, b.language, b.maxCalls, b.find, b.record && canRecord(), b.location && JSON.stringify(b.location)]))!)
  })
  app.get('/api/investigations/:id', async r => { const u = await requireUser(r); return shown(await investigation(r, u)) })
  app.post('/api/investigations/:id/run', paid, async r => {
    const u = await requireUser(r), x = await investigation(r, u), b = body(z.object({ goal: goal.optional() }), r)
    const y = await one<Investigation>(`update investigations set status='researching', goal=coalesce($2,goal), error=null, updated=now() where id=$1 and status in ('draft','failed','ready') returning *`, [x.id, b.goal ?? null])
    if (!y) throw new HttpError(409, 'This search is already under way.')
    await research(y)
    return shown(y)
  })
  /** Everything the user can change while reviewing. A number they type in themselves counts as theirs. */
  app.patch('/api/investigations/:id', async r => {
    const u = await requireUser(r), x = await investigation(r, u)
    const b = body(z.object({
      agentName: agentName.optional(), record: z.boolean().optional(), questions: z.array(z.string().trim().min(1).max(200)).max(8).optional(), share: z.array(z.string().trim().min(1).max(120)).max(6).optional(),
      contacts: z.array(z.object({ id: z.string().max(60), selected: z.boolean(), language: z.string().refine(l => l !== 'auto' && isLangId(l)) })).max(MAX_LEADS).optional(),
      add: z.object({ name: z.string().trim().min(1, 'Add their name.').max(80), phone: z.string().max(25), language: z.string().refine(l => l !== 'auto' && isLangId(l)).default('en') }).optional(),
    }), r)
    if (x.status !== 'ready' || !x.brief) throw new HttpError(409, 'This can’t be changed once calling has started.')
    const contacts = x.candidates.map(c => { const e = b.contacts?.find(k => k.id === c.id); return e ? { ...c, selected: e.selected && !!callable(c.phone), language: e.language } : c })
    if (b.add) {
      const phone = callable(b.add.phone)
      if (!phone) throw new HttpError(400, 'Enter a 10-digit Indian phone number.')
      if (contacts.some(c => c.phone === phone)) throw new HttpError(400, 'That number is already on the list.')
      if (contacts.length >= MAX_LEADS) throw new HttpError(400, `A list can hold ${MAX_LEADS} contacts.`)
      contacts.unshift({ id: id(), name: b.add.name, phone, language: b.add.language, why: 'You chose it', selected: true, source: 'Added by you' })
    }
    const saved = await one(`update investigations set agent_name=$2, record=$3, brief=$4, candidates=$5, updated=now() where id=$1 and status='ready' returning id`, [x.id, b.agentName ?? x.agent_name, (b.record ?? x.record) && canRecord(), JSON.stringify({ ...x.brief, questions: b.questions ?? x.brief.questions, share: b.share ?? x.brief.share }), JSON.stringify(contacts)])
    if (!saved) throw new HttpError(409, 'This can’t be changed once calling has started.')
    return shown(x)
  })
  app.post('/api/investigations/:id/launch', tight, async r => {
    const u = await requireAccount(r), x = await investigation(r, u)
    if (!provider()) throw new HttpError(400, `Phone calling is not set up on this server. Missing: ${missingTelephony().join(', ') || 'an https PUBLIC_URL'}.`)
    await launch(x, u)
    return shown(x)
  })
  app.post('/api/investigations/:id/stop', async r => { const u = await requireUser(r), x = await investigation(r, u); await stop(x); return shown(x) })
  app.post('/api/investigations/:id/report', paid, async r => {
    const u = await requireUser(r), x = await investigation(r, u)
    if (!await one(`update investigations set status='reporting', error=null, updated=now() where id=$1 and status='completed' and report is null returning id`, [x.id])) throw new HttpError(409, 'This report is already written.')
    await writeReport(x.id)
    return shown(x)
  })
  /** Rings the user's own verified phone, then connects this contact. Pressing the button is the approval. */
  app.post('/api/investigations/:id/connect', tight, async r => {
    const u = await requireAccount(r), x = await investigation(r, u), b = body(z.object({ contact: z.string().max(60) }), r)
    const c = x.candidates.find(k => k.id === b.contact), to = callable(c?.phone)
    if (!c || !to) throw new HttpError(400, 'This contact has no number that can be called.')
    const call: CallRequest = { mode: 'bridge', to, name: c.name, purpose: x.brief?.requirement ?? x.goal.slice(0, 300), share: [], source: c.source, language: c.language }, aid = id()
    await q(`insert into actions(id,user_id,payload,expires) values($1,$2,$3,now() + interval '1 minute')`, [aid, u.id, JSON.stringify(call)])
    return { message: (await executeAction(aid, u).catch(e => { throw new HttpError(400, errText(e)) })).message }
  })
  app.delete('/api/investigations/:id', async r => { const u = await requireUser(r); await removeInvestigation(await investigation(r, u)); return { ok: true } })
  app.get('/api/calls/:id/recording', async (r, rep) => {
    const u = await requireUser(r), c = await one<CallRow>('select * from calls where id=$1 and user_id=$2', [(r.params as any).id, u.id])
    if (!c?.payload.recording) throw new HttpError(404, 'There is no recording of this call.')
    return rep.type('audio/mpeg').header('cache-control', 'private, max-age=3600').send(await fetchRecording(c.payload.recording).catch(e => { throw new HttpError(502, errText(e)) }))
  })

  app.post('/api/conversations/:id/files', paid, async r => {
    const u = await requireUser(r), c = await own(r, u)
    if ((await one<{ n: number }>('select count(*)::int as n from files where conversation_id=$1', [c.id]))!.n >= 10) throw new HttpError(400, 'A chat can hold 10 files. Start a new chat to add more.')
    const f = await r.file()
    if (!f) throw new HttpError(400, 'Choose a file first.')
    const data = await f.toBuffer().catch(() => { throw new HttpError(413, 'That file is too big. Files can be up to 5 MB.') })
    const name = (f.filename || 'File').replace(/[\p{Cc}<>"]/gu, '').slice(-100), x = await readFile(name, data).catch(e => { throw new HttpError(400, errText(e)) })
    return one('insert into files(id,conversation_id,name,content,cut) values($1,$2,$3,$4,$5) returning id,name,cut', [id(), c.id, name, x.text, x.cut])
  })
  app.post('/api/conversations/:id/messages', paid, async (r, rep) => {
    const u = await requireUser(r), conv = await own(r, u)
    const { text, file } = body(z.object({ text: z.string().trim().min(1, 'Type a message first.').max(8000, 'That message is too long.'), file: z.string().max(60).optional() }), r)
    if (file && !await one('select 1 from files where id=$1 and conversation_id=$2 and message_id is null', [file, conv.id])) throw new HttpError(400, 'That file isn’t available. Add it again.')
    rep.hijack()
    rep.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' })
    const ctrl = new AbortController()
    rep.raw.on('close', () => ctrl.abort())
    await runTurn({ user: u, conv, text, file, channel: 'web', signal: ctrl.signal, onEvent: e => { if (!rep.raw.writableEnded) rep.raw.write(`data: ${JSON.stringify(e)}\n\n`) } })
    rep.raw.end()
  })
  app.post('/api/messages/:id/feedback', async r => {
    const u = await requireUser(r), b = body(z.object({ value: z.union([z.literal(1), z.literal(-1), z.literal(0)]) }), r)
    await q('update messages m set feedback=$1 from conversations c where m.id=$2 and c.id=m.conversation_id and c.user_id=$3', [b.value, (r.params as any).id, u.id])
    return { ok: true }
  })

  // ---- speech and translation
  app.post('/api/tts', paid, async (r, rep) => { const u = await requireUser(r), b = body(z.object({ text: z.string().min(1).max(5000), language: z.string(), agent: z.string().max(60).optional() }), r); return rep.type('audio/mpeg').send(await tts(b.text, b.language, b.agent ? (await agentFor(b.agent, u.id))?.custom?.voice : null)) })
  app.post('/api/stt', paid, async r => {
    await requireUser(r)
    const f = await r.file()
    if (!f || !/^(audio|video)\//.test(f.mimetype)) throw new HttpError(400, 'Send an audio recording.')
    return transcribe(await f.toBuffer(), f.mimetype, (r.query as any).language)
  })
  app.post('/api/translate', paid, async r => { await requireUser(r); const b = body(z.object({ text: z.string().min(1).max(6000), to: z.string().refine(x => x !== 'auto' && isLangId(x)) }), r); return { text: await translate(b.text, b.to) } })

  // ---- calls: nothing dials without one of these explicit requests
  app.post('/api/calls/me', tight, async r => {
    const u = await requireAccount(r), b = body(z.object({ conversationId: z.string(), phone: z.string().max(20).optional() }), r)
    const c = await getConversation(b.conversationId, u.id)
    if (!c) throw new HttpError(404, 'Conversation not found.')
    return publicCall(await callMe(u, c, b.phone).catch(e => { throw new HttpError(400, errText(e)) }))
  })
  app.post('/api/actions/:id/approve', tight, async r => { const u = await requireAccount(r); const x = await executeAction((r.params as any).id, u).catch(e => { throw new HttpError(400, errText(e)) }); return { message: x.message, call: x.call && publicCall(x.call) } })
  app.post('/api/actions/:id/cancel', async r => { const u = await requireUser(r); await q(`update actions set status='cancelled' where id=$1 and user_id=$2 and status='pending'`, [(r.params as any).id, u.id]); return { ok: true } })
  app.get('/api/calls', async r => { const u = await requireUser(r); return (await q<CallRow>('select * from calls where user_id=$1 order by created desc limit 50', [u.id])).map(publicCall) })

  // ---- reminders and insights
  app.get('/api/reminders', async r => { const u = await requireUser(r); return q('select id,text,due,done from reminders where user_id=$1 and not done order by due limit 50', [u.id]) })
  app.post('/api/reminders/:id/done', async r => { const u = await requireUser(r); await q('update reminders set done=true where id=$1 and user_id=$2', [(r.params as any).id, u.id]); return { ok: true } })
  app.get('/api/insights', async r => {
    const u = await requireUser(r)
    const [agents, tools, feedback] = await Promise.all([
      q(`select agent_id, count(*)::int turns, percentile_cont(0.5) within group (order by ms)::int median_ms, avg(case when ok then 1.0 else 0 end)::float ok_rate from metrics where user_id=$1 and kind='turn' group by agent_id order by turns desc`, [u.id]),
      q(`select name, count(*)::int uses, percentile_cont(0.5) within group (order by ms)::int median_ms, avg(case when ok then 1.0 else 0 end)::float ok_rate from metrics where user_id=$1 and kind='tool' group by name order by uses desc`, [u.id]),
      q(`select agent_id, count(*) filter (where feedback=1)::int up, count(*) filter (where feedback=-1)::int down from messages m join conversations c on c.id=m.conversation_id where c.user_id=$1 and feedback<>0 group by m.agent_id`.replace('select agent_id', 'select m.agent_id'), [u.id]),
    ])
    return { agents, tools, feedback }
  })
  app.setErrorHandler((e: any, _r, rep) => {
    const code = e instanceof SarvamError ? 502 : e.statusCode ?? 500
    if (code >= 500 && !(e instanceof SarvamError)) app.log.error(e)
    rep.code(code).send({ error: code === 429 ? 'Too many requests. Wait a moment and try again.' : code < 500 || e instanceof SarvamError ? e.message : 'Something went wrong on the server.' })
  })
}
