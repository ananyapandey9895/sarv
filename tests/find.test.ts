import assert from 'node:assert/strict'
import { test } from 'node:test'
import { base, Client, db, hear, isSummary, PhoneLine, state, summary, until } from './harness.ts'
const { twilioSignature } = await import('../server/telephony/providers.ts')
const { numbersIn, resume } = await import('../server/investigate.ts')

const schema = (b: any) => b.response_format?.json_schema?.name
const plan = (o: object = {}) => ({ json: { requirement: 'A 2-sharing PG in Chennai', about: "I'm calling to ask about a 2-sharing PG in Chennai.", place: 'Chennai', category: 'hospital', query: 'PG', local_language: 'ta', questions: ['Is a room free?', 'What is the rent?'], share: ['Budget: ₹10,000', 'Phone: 98765 43210'], contacts: [{ name: 'Raju', phone: '+91 98400 00001', language: 'ta', reason: 'Chennai', notes: 'Live in out PG' }, { name: 'Made up', phone: '+919999999999', language: 'ta', reason: '', notes: '' }], ...o } })
const report = { json: { summary: 'Raju fits.', ranked: [{ contact: 'C1', score: 70, verdict: 'Good', findings: ['Rent 10000'], missing: ['Curfew'] }], next: [{ priority: 'high', title: 'Visit', detail: 'Soon' }] } }
const BRIEF = 'PG in Chennai, 2 sharing.\n1. Raju: +91 98400 00001\n2. Meena, 9840000002'
const get = async (c: Client, id: string) => (await c.req('GET', '/api/investigations/' + id)).data
const hook = (path: string, form: Record<string, string>, sig?: string) => fetch(base + path, { method: 'POST', headers: { 'x-twilio-signature': sig ?? twilioSignature('http://yapper.test' + path, form, 'secret') }, body: new URLSearchParams(form) })
const form = () => state.twilio.at(-1)!.form
const line = () => new PhoneLine(form().get('Twiml')!.match(/name="token" value="([^"]+)"/)![1])
const ready = async (c: Client, o: object = {}) => { state.chat = b => schema(b) === 'call_brief' ? plan() : isSummary(b) ? summary : schema(b) === 'call_report' ? report : { text: 'Thank you, goodbye.', tools: [['end_call', {}]] }; const x = (await c.req('POST', '/api/investigations', { goal: BRIEF, agentName: 'Loki', find: false, ...o })).data; const r = await c.req('POST', `/api/investigations/${x.id}/run`); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data }

test('phone numbers are read exactly, never joined to the next line, a count or a price', () => {
  assert.deepEqual(numbersIn(BRIEF), ['+919840000001', '+919840000002'])
  assert.deepEqual(numbersIn('9900001111 2 sharing\n080 4123 4567\n099000 01112, 00919900001113'), ['+919900001111', '+918041234567', '+919900001112', '+919900001113'])
  assert.deepEqual(numbersIn('rent 60000 70000, call 112 or 1800 123 4567, id 12345678901234, 15,000'), [])
})
test('a brief becomes contacts: pasted ones kept, invented ones dropped, places added', async () => {
  const c = await Client.guest(), x = await ready(c, { find: true })
  assert.equal(x.status, 'ready'); assert.equal(x.agentName, 'Loki')
  assert.deepEqual(x.contacts.map((k: any) => [k.name, k.phone, k.source, k.selected]), [['Raju', '+919840000001', 'Your brief', true], ['Contact 2', '+919840000002', 'Your brief', true], ['Test City Hospital', '+911202400222', 'OpenStreetMap', true], ['Far Hospital', null, 'OpenStreetMap', false]])
  assert.deepEqual(x.brief.share, ['Budget: ₹10,000'], 'a phone number is never shared')
  assert.equal((await c.req('POST', `/api/investigations/${x.id}/launch`)).status, 400, 'guests cannot call')
  const other = await Client.member('peek@example.com')
  for (const [m, p] of [['GET', ''], ['POST', '/launch'], ['POST', '/stop'], ['DELETE', '']]) assert.equal((await other.req(m, `/api/investigations/${x.id}${p}`)).status, 404, m + p)
})
test('calls go out one at a time after launch, with a live transcript, and end in a report', async () => {
  const c = await Client.member('find@example.com'), x = await ready(c, { record: true }), n = state.twilio.length, url = `/api/investigations/${x.id}`
  await c.req('PATCH', url, { questions: ['Is food included?'], contacts: x.contacts.map((k: any) => ({ id: k.id, selected: true, language: 'en' })) })
  assert.equal(state.twilio.length, n, 'nothing dialled during review')
  const both = await Promise.all([1, 2].map(() => c.req('POST', url + '/launch'))); assert.deepEqual(both.map(r => r.status).sort(), [200, 409])
  assert.equal(state.twilio.length, n + 1, 'only the first call'); assert.equal(form().get('To'), '+919840000001'); assert.equal(form().get('Record'), 'true')
  assert.equal((await c.req('PATCH', url, { questions: ['x'] })).status, 409)
  state.ttsText.length = 0
  let p = line(); await until(() => state.ttsText.some(t => /Loki, an AI assistant/.test(t)), 'opening'); assert.match(state.ttsText.join(' '), /being recorded/)
  hear('Yes, ten thousand'); await until(async () => (await get(c, x.id)).calls[0].transcript.some((t: any) => !t.ai && /ten thousand/.test(t.text)), 'live transcript')
  await until(() => p.closed, 'hang up')
  const sys = state.chats.find(b => /You are Loki/.test(b.messages[0].content))!.messages[0].content; assert.match(sys, /- Is food included\?/); assert.match(sys, /Budget: ₹10,000/); assert.ok(!/98765/.test(sys))
  await until(() => state.twilio.length === n + 2, 'second call'); assert.equal(form().get('To'), '+919840000002')
  const call = (await get(c, x.id)).calls, rec = `/telephony/twilio/recording?call=${call[0].id}`, sid = 'RE' + 'a'.repeat(32)
  assert.equal((await hook(rec, { RecordingSid: sid, RecordingStatus: 'completed' }, 'bad')).status, 403)
  await hook(rec, { RecordingSid: sid, RecordingStatus: 'completed' }); assert.equal((await get(c, x.id)).calls[0].recorded, true)
  assert.equal((await c.req('GET', `/api/calls/${call[0].id}/recording`)).status, 200)
  assert.equal((await (await Client.guest()).req('GET', `/api/calls/${call[0].id}/recording`)).status, 404)
  await hook(`/telephony/twilio/status?call=${call[1].id}`, { CallStatus: 'no-answer' })
  const done = await until(async () => { const y = await get(c, x.id); return y.status === 'completed' && y }, 'report')
  assert.equal(done.report.ranked[0].contact, x.contacts[0].id); assert.equal(done.report.ranked[0].score, 10, 'score is capped'); assert.deepEqual(done.calls.map((k: any) => k.status), ['completed', 'no-answer'])
  assert.equal((await c.req('DELETE', '/api/me')).status, 200); assert.ok(state.twilio.some(t => t.path.includes(`/Recordings/${sid}`)), 'deleting the account deletes its recordings')
})
test('stop ends the current call and dials nobody else', async () => {
  const c = await Client.member('stop@example.com'), x = await ready(c)
  await c.req('POST', `/api/investigations/${x.id}/launch`); const n = state.twilio.length
  await c.req('POST', `/api/investigations/${x.id}/stop`)
  assert.equal(state.twilio.length, n + 1); assert.equal(form().get('Status'), 'completed', 'ringing call is hung up')
  await hook(`/telephony/twilio/status?call=${(await get(c, x.id)).calls[0].id}`, { CallStatus: 'canceled' })
  const done = await until(async () => { const y = await get(c, x.id); return y.status === 'completed' && y }, 'finished'); assert.equal(done.calls.length, 1); assert.equal(state.twilio.length, n + 1); assert.equal(done.report.ranked.length, 0)
  assert.equal((await c.req('DELETE', `/api/investigations/${x.id}`)).status, 200)
})
test('the daily limit, bad numbers and lost callbacks are handled', async () => {
  const c = await Client.member('limit@example.com'), x = await ready(c), url = `/api/investigations/${x.id}`, add = (phone: string) => c.req('PATCH', url, { add: { name: 'A', phone } })
  for (const bad of ['112', '12345', '1800 123 4567', '9840000001']) assert.equal((await add(bad)).status, 400, bad)
  assert.equal((await add('98400 00009')).data.contacts[0].source, 'Added by you')
  const uid = (await c.req('POST', '/api/session')).data.id
  await db.q(`insert into calls(id,user_id,provider,mode,direction,ended) select 'lim'||g,$1,'twilio','ai_task','outbound',now() from generate_series(1,8) g`, [uid])
  const no = await c.req('POST', url + '/launch'); assert.equal(no.status, 400); assert.match(no.data.error, /2 more calls/)
  await db.q(`delete from calls where id like 'lim%'`); assert.equal((await c.req('POST', url + '/launch')).status, 200)
  await db.q(`update calls set created=now()-interval '1 hour' where investigation_id=$1`, [x.id]); const n = state.twilio.length
  await resume(); await until(() => state.twilio.length > n, 'moves on after a lost call'); assert.equal((await get(c, x.id)).calls[0].status, 'failed')
})
