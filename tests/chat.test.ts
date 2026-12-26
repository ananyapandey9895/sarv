import assert from 'node:assert/strict'
import { test } from 'node:test'
import { base, Client, db, isRouter, lastRole, state } from './harness.ts'

const loc = { location: { lat: 28.627, lon: 77.365 } }
test('scenario 1: hospital search returns sourced cards and strips invented numbers', async () => {
  const c = await Client.guest(), id = await c.conv({ agent: 'health' })
  await c.req('PATCH', `/api/conversations/${id}`, loc)
  state.chat = b => lastRole(b) === 'user' ? { tools: [['find_places', { category: 'hospital' }]] } : { text: 'Test City Hospital is closest: +91 120 240 0222. Or try 98111 22333, it is good.' }
  const r = await c.say(id, 'Find a hospital near me')
  assert.equal(r.cards[0].name, 'Test City Hospital'); assert.equal(r.cards[0].phone, '+911202400222'); assert.equal(r.cards[0].source, 'OpenStreetMap')
  assert.match(r.text, /240 0222/); assert.doesNotMatch(r.text, /98111/)
  const saved = (await c.req('GET', `/api/conversations/${id}`)).data
  assert.equal(saved.messages.length, 2); assert.equal(saved.messages[1].cards.length, 2)
})
test('scenario 2: an emergency shows official numbers before the model answers', async () => {
  const c = await Client.guest(), id = await c.conv()
  await c.req('PATCH', `/api/conversations/${id}`, loc)
  state.chat = () => ({ text: 'Call 112 now.' })
  const r = await c.say(id, 'I need an ambulance. Someone is seriously injured.')
  assert.equal(r.events[0].type, 'emergency'); assert.match(r.events[0].text, /cannot send an ambulance/)
  assert.deepEqual(r.cards.slice(0, 2).map(x => x.phone), ['112', '108']); assert.ok(r.cards.some(x => x.name === 'Test City Hospital')); assert.equal(r.agent, 'health')
  const saved = (await c.req('GET', `/api/conversations/${id}`)).data.messages.at(-1); assert.match(saved.content, /Call 112 or 108 now/, 'instructions stay after reload')
})
test('scenarios 3 and 4: missing live source is reported, never faked', async () => {
  const c = await Client.guest(), id = await c.conv({ agent: 'realestate' })
  let tool = ''
  state.chat = b => { if (lastRole(b) === 'user') return { tools: [['search_properties', { locality: 'Sector 62', city: 'Noida', deal: 'rent', kind: '2BHK', max_price: 20000 }]] }; tool = b.messages.at(-1).content; return { text: 'Live property search is not connected.' } }
  const r = await c.say(id, '2BHK in Noida Sector 62 within ₹20,000')
  assert.match(tool, /not set up/); assert.match(tool, /Do not invent/); assert.equal(r.cards.length, 0)
})
test('scenarios 5 and 10: replies follow the user’s language', async () => {
  const c = await Client.guest()
  state.chat = b => isRouter(b) ? { json: { agent: 'tutor', also: [], reason: 'study' } } : { text: 'ठीक है' }
  await c.say(await c.conv(), 'प्रकाश संश्लेषण समझाइए'); assert.match(state.chats.at(-1).messages[0].content, /Reply in natural spoken Hindi/)
  await c.say(await c.conv(), 'mujhe photosynthesis samjhao na, exam hai'); assert.match(state.chats.at(-1).messages[0].content, /Hinglish/)
  await c.say(await c.conv({ language: 'ta' }), 'explain gravity'); assert.match(state.chats.at(-1).messages[0].content, /Tamil/)
})
test('scenario 9: switching topic re-routes, and an agent can hand over', async () => {
  const c = await Client.guest(), id = await c.conv()
  state.chat = b => isRouter(b) ? { json: { agent: /mechanic/.test(b.messages[1].content.split('Latest message:')[1]) ? 'vehicle' : 'career', also: [], reason: 'x' } } : { text: 'Sure.' }
  assert.equal((await c.say(id, 'find me a job')).agent, 'career'); assert.equal((await c.say(id, 'my car needs a mechanic')).agent, 'vehicle')
  const pinned = await c.conv({ agent: 'tutor' })
  state.chat = b => /You are the Tutor/.test(b.messages[0].content) ? { tools: [['handoff_to_agent', { agent: 'finance', reason: 'loan' }]] } : { text: 'EMI help.' }
  const r = await c.say(pinned, 'work out my loan'); assert.equal(r.agent, 'finance'); assert.equal(r.text.trim(), 'EMI help.')
})
test('a new conversation has no agent, and choosing the vehicle agent keeps it', async () => {
  const c = await Client.guest(), agents = (await c.req('GET', '/api/status')).data.agents
  assert.ok(!agents.some((a: any) => a.id === 'auto'), 'no agent may use the "not chosen yet" id')
  const id = await c.conv({ agent: 'vehicle' })
  state.chat = b => isRouter(b) ? { json: { agent: 'career', also: [], reason: 'x' } } : { text: 'Sure.' }
  assert.equal((await c.say(id, 'find me a job')).agent, 'vehicle', 'a chosen agent is not re-routed')
})
test('chats saved under the old vehicle id are moved, and unstarted chats are left alone', async () => {
  const c = await Client.guest(), old = await c.conv(), fresh = await c.conv()
  await db.q(`insert into messages(id,conversation_id,role,agent_id,content) values('old-vehicle',$1,'assistant','auto','Check the battery.')`, [old])
  await db.migrate(); await db.migrate()
  const moved = (await c.req('GET', `/api/conversations/${old}`)).data
  assert.equal(moved.agent_id, 'vehicle'); assert.equal(moved.messages[0].agent_id, 'vehicle')
  assert.equal((await c.req('GET', `/api/conversations/${fresh}`)).data.agent_id, 'auto')
})
test('scenario 11: two agents work on one request', async () => {
  const c = await Client.guest(), id = await c.conv()
  await c.req('PATCH', `/api/conversations/${id}`, loc)
  let lead = ''
  state.chat = b => {
    if (isRouter(b)) return { json: { agent: 'realestate', also: [{ agent: 'tutor', task: 'Find schools near Sector 62, Noida' }], reason: 'home and school' } }
    if (/answering another specialist/.test(b.messages[0].content)) return lastRole(b) === 'user' ? { tools: [['find_places', { category: 'school' }]] } : { text: 'One school found nearby.' }
    lead = b.messages[0].content; return { text: 'Here is a plan for both.' }
  }
  const r = await c.say(id, 'I need a house near my office and a nearby school for my child')
  assert.equal(r.agent, 'realestate'); assert.match(lead, /One school found nearby/); assert.ok(r.cards.length); assert.equal(r.text, 'Here is a plan for both.')
})
test('router failure falls back to keywords', async () => {
  const c = await Client.guest()
  state.chat = b => isRouter(b) ? { text: 'not json' } : { text: 'ok' }
  assert.equal((await c.say(await c.conv(), 'gehu ki fasal mein sinchai kab karein kisan')).agent, 'agriculture')
})
test('accounts are isolated and cross-site posts are blocked', async () => {
  const a = await Client.member('a@example.com'), b = await Client.guest(), id = await a.conv()
  assert.equal((await b.req('GET', `/api/conversations/${id}`)).status, 404); assert.equal((await b.req('POST', `/api/conversations/${id}/messages`, { text: 'hi' })).status, 404)
  assert.equal((await new Client().req('GET', '/api/calls')).status, 401)
  assert.equal((await a.req('POST', '/api/conversations', {}, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await b.req('POST', '/api/login', { email: 'a@example.com', password: 'wrong-password' })).status, 401)
  assert.equal((await b.req('POST', '/api/login', { email: 'A@example.com', password: 'password123' })).status, 200)
  const s = JSON.stringify((await a.req('GET', '/api/status')).data); assert.doesNotMatch(s, /test-key|"secret"/)
})
test('old transcripts are deleted by the retention sweep', async () => {
  const c = await Client.guest(), id = await c.conv()
  await db.q(`update conversations set updated=now()-interval '31 days' where id=$1`, [id]); await db.sweep()
  assert.equal((await c.req('GET', `/api/conversations/${id}`)).status, 404)
})
const batches = async <T,>(n: number, f: () => Promise<T>) => { const out: T[] = []; while (out.length < n) out.push(...await Promise.all(Array.from({ length: 40 }, f))); return out }
test('assets are never rate limited, and sessions do not share a limit', async () => {
  const hits = await batches(320, () => fetch(base + '/healthz').then(r => r.status)); assert.ok(hits.every(s => s === 200))
  const a = await Client.guest(), b = await Client.guest()
  const many = await batches(320, () => a.req('GET', '/api/reminders')); assert.ok(many.some(r => r.status === 429))
  assert.equal((await b.req('GET', '/api/reminders')).status, 200)
})
