import assert from 'node:assert/strict'
import { test } from 'node:test'
import { base, Client, db, hear, hearPartial, isRouter, isSummary, lastRole, PhoneLine, state, summary, until } from './harness.ts'
const { twilioSignature } = await import('../server/telephony/providers.ts')

const hook = (path: string, form: Record<string, string>, sig?: string) => fetch(base + path, { method: 'POST', headers: { 'x-twilio-signature': sig ?? twilioSignature('http://yapper.test' + path, form, 'secret') }, body: new URLSearchParams(form) })
const tokenOf = (twiml: string) => twiml.match(/name="token" value="([^"]+)"/)![1]
const verify = (email: string, phone: string) => db.q('update users set phone=$2 where email=$1', [email, phone])
const said = (re: RegExp) => until(() => state.ttsText.find(t => re.test(t)), String(re))
const call = async (c: Client, i = 0) => (await c.req('GET', '/api/calls')).data[i]
const loc = { location: { lat: 28.627, lon: 77.365 } }

test('scenario 7: inbound call greets, routes, answers, and stops when interrupted', async () => {
  assert.equal((await hook('/telephony/twilio/voice', { CallSid: 'CA9', From: '+919000000001' }, 'bad')).status, 403)
  const token = tokenOf(await (await hook('/telephony/twilio/voice', { CallSid: 'CA9', From: '+919000000001' })).text())
  state.chat = b => isSummary(b) ? summary : isRouter(b) ? { json: { agent: 'travel', also: [], reason: '' } } : { text: 'Jaipur is lovely in winter. How many days do you have?' }
  const p = new PhoneLine(token)
  await said(/Yapper, an AI assistant/)
  const u = state.sttUrls.at(-1)!.searchParams; assert.equal(u.get('encoding'), 'mulaw'); assert.equal(u.get('sample_rate'), '8000'); assert.equal(state.ttsConfig.at(-1).output_audio_codec, 'mulaw')
  await until(() => p.got.some(m => m.event === 'mark'), 'greeting mark')
  p.autoMark = false
  hear('plan a trip to Jaipur'); await said(/Jaipur is lovely/)
  await until(() => p.got.filter(m => m.event === 'mark').length >= 2, 'reply mark')
  hearPartial('wait'); await until(() => p.got.some(m => m.event === 'clear'), 'barge-in clear')
  assert.equal(state.chats.at(-1).model, 'sarvam-105b-conversations')
  // A used token can't open a second stream.
  const replay = new PhoneLine(token); await until(() => replay.closed, 'replay rejected')
  p.send({ event: 'stop' }); await until(() => p.closed, 'hang up')
})
test('caller ID alone does not unlock history, but the PIN does', async () => {
  const c = await Client.member('pin@example.com'); await verify('pin@example.com', '+919000000002')
  assert.equal((await c.req('PATCH', '/api/me', { pin: '4821' })).status, 200)
  state.chat = b => isSummary(b) ? summary : isRouter(b) ? { json: { agent: 'realestate', also: [], reason: '' } } : { text: 'Noted, Sector 62.' }
  const id = await c.conv(); await c.say(id, 'I want a flat in Sector 62')
  state.ttsText.length = 0
  const p = new PhoneLine(tokenOf(await (await hook('/telephony/twilio/voice', { CallSid: 'CA10', From: '+919000000002' })).text()))
  await said(/enter your four digit PIN/); assert.ok(!state.ttsText.some(t => /Sector 62/.test(t)))
  p.dial('1111'); await said(/did not match/)
  p.dial('4821'); await said(/We were talking about: I want a flat in Sector 62/)
  hear('which sector did I say'); await until(async () => (await c.req('GET', `/api/conversations/${id}`)).data.messages.length === 4, 'web sees the phone turn')
  assert.match(JSON.stringify(state.chats.at(-1).messages), /I want a flat in Sector 62/)
  p.send({ event: 'stop' }); await until(() => p.closed)
})
test('scenario 6: "call me" verifies a new phone with an on-screen code', async () => {
  const c = await Client.member('me@example.com'), id = await c.conv({ agent: 'health' })
  assert.equal((await (await Client.guest()).req('POST', '/api/calls/me', { conversationId: id })).status, 404)
  const r = await c.req('POST', '/api/calls/me', { conversationId: id, phone: '90000 00003' })
  assert.equal(r.status, 200); assert.match(r.data.code, /^\d{4}$/)
  const tw = state.twilio.at(-1)!; assert.equal(tw.form.get('To'), '+919000000003')
  state.ttsText.length = 0
  const p = new PhoneLine(tokenOf(tw.form.get('Twiml')!))
  await said(/four digit code/); const n = state.chats.length
  hear('hello'); await new Promise(x => setTimeout(x, 80)); assert.equal(state.chats.length, n, 'no AI before verification')
  p.dial(r.data.code); await said(/health questions/)
  assert.equal((await c.req('POST', '/api/session')).data.phone, '+919000000003')
  p.send({ event: 'stop' }); await until(() => p.closed)
})
test('Hindi callers hear the product name', async () => {
  const c = await Client.member('hindi@example.com')
  const conv = (await c.req('POST', '/api/conversations', { agent: 'health', language: 'hi' })).data
  assert.equal((await c.req('POST', '/api/calls/me', { conversationId: conv.id, phone: '9000000031' })).status, 200)
  const p = new PhoneLine(tokenOf(state.twilio.at(-1)!.form.get('Twiml')!))
  await said(/नमस्ते, यह यैपर है/)
  p.send({ event: 'stop' }); await until(() => p.closed, 'hang up')
})
test('scenario 8: AI calls a business only after approval, shares only approved facts, and reports back', async () => {
  const c = await Client.member('biz@example.com'), id = await c.conv({ agent: 'health' })
  await c.req('PATCH', `/api/conversations/${id}`, loc)
  const req = (phone: string) => ({ tools: [['request_call', { mode: 'ai_task', phone, name: 'Clinic', purpose: 'I want to ask if you are open today.', share: ['Name: Asha'] }]] as [string, object][] })
  let step = 0, result = ''
  state.chat = b => isSummary(b) ? summary : lastRole(b) === 'tool' ? (result = b.messages.at(-1).content, { text: 'Shall I call?' }) : [() => req('+919999999999'), () => ({ tools: [['find_places', { category: 'hospital' }]] as [string, object][] }), () => req('+911202400222')][step++]()
  let r = await c.say(id, 'call the clinic'); assert.match(result, /did not come from a verified result/); assert.equal(r.cards.length, 0)
  await c.say(id, 'find one'); const dialled = state.twilio.length
  r = await c.say(id, 'call the first one'); const action = r.cards.find(x => x.type === 'action')
  assert.equal(action.call.name, 'Test City Hospital'); assert.equal(state.twilio.length, dialled, 'nothing dialled before approval')
  assert.equal((await (await Client.member('other@example.com')).req('POST', `/api/actions/${action.id}/approve`)).status, 400)
  const both = await Promise.all([1, 2].map(() => c.req('POST', `/api/actions/${action.id}/approve`)))
  assert.deepEqual(both.map(x => x.status).sort(), [200, 400]); assert.equal(state.twilio.length, dialled + 1, 'double click dials once')
  const p = new PhoneLine(tokenOf(state.twilio.at(-1)!.form.get('Twiml')!)); await said(/AI assistant calling for a customer/)
  state.chat = b => isSummary(b) ? summary : { text: 'Thank you, goodbye.', tools: [['end_call', {}]] }
  hear('Yes, open till six'); await until(() => p.closed, 'AI ends the call')
  const task = state.chats.find(b => /on behalf of a customer/.test(b.messages[0].content)); assert.match(task.messages[0].content, /ONLY these customer details: Name: Asha/)
  await until(async () => (await call(c)).summary, 'summary'); const done = await call(c); assert.equal(done.status, 'completed')
  const conv = (await c.req('GET', `/api/conversations/${id}`)).data; assert.match(conv.messages.at(-1).content, /Open until 6 pm/)
  const sid = `/telephony/twilio/status?call=${done.id}`; await hook(sid, { CallStatus: 'ringing' }); assert.equal((await call(c)).status, 'completed', 'late callback ignored')
})
test('spoken yes transfers a live call; emergency numbers are never dialled', async () => {
  const token = tokenOf(await (await hook('/telephony/twilio/voice', { CallSid: 'CA77', From: '+919000000009' })).text())
  let n = 0
  state.chat = b => isSummary(b) ? summary : isRouter(b) ? { json: { agent: 'health', also: [], reason: '' } } : lastRole(b) === 'tool' ? { text: 'Okay.' } : { tools: [[['request_call', { mode: 'transfer', phone: '108', name: 'x', purpose: 'get an ambulance', share: [] }]], [['request_call', { mode: 'transfer', phone: '0120 240 0222', name: 'City Hospital', purpose: 'speak to reception', share: [] }]]][n++] as [string, object][] }
  state.ttsText.length = 0
  const p = new PhoneLine(token, 'CA77'); await said(/Yapper/)
  hear('connect me to 108'); await said(/Okay/); const before = state.twilio.length
  const tool = await until(() => state.chats.findLast(b => lastRole(b) === 'tool')); assert.match(tool.messages.at(-1).content, /cannot be called through the platform/)
  hear('connect me to 0120 240 0222'); await said(/Say yes to call/); assert.equal(state.twilio.length, before)
  hear('yes'); const t = await until(() => state.twilio[before], 'transfer'); assert.match(t.path, /Calls\/CA77\.json$/); assert.match(t.form.get('Twiml')!, /<Number>\+911202400222<\/Number>/)
  p.send({ event: 'stop' }); await until(() => p.closed)
})
test('WhatsApp messages use the same engine', async () => {
  state.chat = b => isRouter(b) ? { json: { agent: 'daily', also: [], reason: '' } } : { text: 'Namaste!' }
  const n = state.twilio.length
  assert.equal((await hook('/telephony/twilio/whatsapp', { From: 'whatsapp:+919000000011', Body: 'hello', ProfileName: 'Ravi' })).status, 200)
  const m = await until(() => state.twilio[n]); assert.equal(m.form.get('Body'), 'Namaste!'); assert.equal(m.form.get('To'), 'whatsapp:+919000000011')
})
