import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client, db, lastRole, state } from './harness.ts'
import { faceFrom, PARTS } from '../shared/agent.ts'
const { claimCheckins, indiaNow } = await import('../server/agents/custom.ts')
const { checkins } = await import('../server/app.ts')

const draft = (o: object = {}) => ({ name: 'Chai', tagline: 'Tea and talk', tone: 'warm', instructions: 'You talk about tea. SECRET-BRIEF', greeting: 'Chai?', prompts: ['Which tea?'], skills: ['weather'], voice: 'shubh', callsYou: 'Boss', face: faceFrom('chai'), checkin: null, ...o })
const make = async (c: Client, o: object = {}) => { const r = await c.req('POST', '/api/agents', draft(o)); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data }
const system = () => state.chats.at(-1).messages[0].content as string

test('the same words always give the same face, and different words usually do not', () => {
  assert.deepEqual(faceFrom('My dadi'), faceFrom(' my DADI ')); assert.notDeepEqual(faceFrom('gym'), faceFrom('chai'))
  for (let i = 0; i < 500; i++) for (const [k, v] of Object.entries(faceFrom('x' + i))) assert.ok(v >= 0 && v < PARTS[k as keyof typeof PARTS])
})
test('one sentence becomes an agent, bad model output is tidied, and a refused idea says why', async () => {
  const c = await Client.guest()
  state.chat = () => ({ json: { ok: true, problem: '', name: 'Dadi', tagline: 'Recipes', tone: 'grumpy', instructions: 'You cook.', greeting: 'Beta?', prompts: ['a', 'b', 'c', 'd', 'e'], skills: ['web', 'rm -rf'] } })
  const d = (await c.req('POST', '/api/agents/draft', { idea: 'my dadi who cooks' })).data
  assert.equal(d.tone, 'warm'); assert.deepEqual(d.skills, ['calls', 'web']); assert.equal(d.prompts.length, 3); assert.deepEqual(d.face, faceFrom('my dadi who cooks'))
  assert.equal((await c.req('POST', '/api/agents', d)).status, 200, 'a draft can be saved as it is')
  const changed = (await c.req('POST', '/api/agents/draft', { idea: 'funnier', current: { ...d, callsYou: 'Raja' } })).data
  assert.equal(changed.callsYou, 'Raja'); assert.deepEqual(changed.face, d.face)
  state.chat = () => ({ json: { ok: false, problem: 'I can’t copy a real person.' } }); const no = await c.req('POST', '/api/agents/draft', { idea: 'pretend to be a famous actor' }); assert.equal(no.status, 422); assert.match(no.data.error, /real person/)
  state.chat = () => ({ text: 'not json' }); assert.equal((await c.req('POST', '/api/agents/draft', { idea: 'anything' })).status, 422)
})
test('an agent greets first, follows its brief, keeps the safety rules and only gets its own skills', async () => {
  const c = await Client.guest(), a = await make(c), id = await c.conv({ agent: a.id })
  assert.equal((await c.req('GET', `/api/conversations/${id}`)).data.messages[0].content, 'Chai?')
  state.chat = () => ({ text: 'Assam. Or call 98111 22333.' })
  const r = await c.say(id, 'which tea?')
  assert.equal(r.agent, a.id); assert.doesNotMatch(r.text, /98111/, 'invented numbers are still removed')
  assert.match(system(), /You are Chai, a personal AI agent/); assert.match(system(), /SECRET-BRIEF/); assert.match(system(), /CALL THE USER: Boss/); assert.match(system(), /Never ask for passwords/); assert.match(system(), /Never claim to be a real person/)
  const tools = state.chats.at(-1).tools.map((t: any) => t.function.name)
  assert.ok(tools.includes('get_weather') && tools.includes('remember')); assert.ok(!tools.includes('request_call') && !tools.includes('handoff_to_agent'))
  assert.equal((await c.req('GET', `/api/conversations/${id}`)).data.title, 'which tea?')
})
test('an emergency is answered by the health agent, then the chat goes back to its own agent', async () => {
  const c = await Client.guest(), a = await make(c), id = await c.conv({ agent: a.id })
  state.chat = () => ({ text: 'Call 112.' })
  assert.equal((await c.say(id, 'someone is unconscious, I need an ambulance')).events[0].type, 'emergency')
  assert.equal((await c.say(id, 'thanks')).agent, a.id)
})
test('memory carries across chats, and is private to each person and agent', async () => {
  const c = await Client.guest(), a = await make(c), other = await make(c, { name: 'Gym' })
  state.chat = b => lastRole(b) === 'user' ? { tools: [['remember', { fact: 'Is vegetarian' }]] } : { text: 'Noted.' }
  const r = await c.say(await c.conv({ agent: a.id }), 'I am vegetarian'); assert.equal(r.cards[0].type, 'memory')
  state.chat = () => ({ text: 'ok' })
  await c.say(await c.conv({ agent: a.id }), 'dinner ideas?'); assert.match(system(), /Is vegetarian/)
  await c.say(await c.conv({ agent: other.id }), 'hi'); assert.doesNotMatch(system(), /Is vegetarian/)
  await c.req('PATCH', `/api/agents/${a.id}`, { shared: true })
  const b = await Client.guest(); assert.deepEqual((await b.req('GET', `/api/agents/${a.id}/memories`)).data, [])
  await b.say(await b.conv({ agent: a.id }), 'hi'); assert.doesNotMatch(system(), /Is vegetarian|Boss/)
  const m = (await c.req('GET', `/api/agents/${a.id}/memories`)).data[0]
  await b.req('DELETE', `/api/memories/${m.id}`); assert.equal((await c.req('GET', `/api/agents/${a.id}/memories`)).data.length, 1, 'someone else cannot delete it')
  await c.req('DELETE', `/api/memories/${m.id}`); assert.equal((await c.req('GET', `/api/agents/${a.id}/memories`)).data.length, 0)
})
test('an agent is private until shared, and sharing hides what is private to its maker', async () => {
  const c = await Client.guest(), b = await Client.guest(), a = await make(c, { checkin: { time: '08:00', days: [1], about: 'my private goal', ring: false } })
  assert.equal((await b.req('GET', `/api/agents/${a.id}`)).status, 404); assert.equal((await b.req('POST', '/api/conversations', { agent: a.id })).status, 400); assert.equal((await b.req('POST', `/api/agents/${a.id}/remix`)).status, 404)
  await c.req('PATCH', `/api/agents/${a.id}`, { shared: true })
  const seen = (await b.req('GET', `/api/agents/${a.id}`)).data; assert.equal(seen.mine, false); assert.doesNotMatch(JSON.stringify(seen), /SECRET-BRIEF|Boss|private goal/)
  for (const [m, p, x] of [['PUT', '', draft()], ['PATCH', '', { shared: false }], ['DELETE', '', undefined], ['POST', '/checkin', undefined]] as const) assert.equal((await b.req(m, `/api/agents/${a.id}${p}`, x)).status, 404, m + p)
  const copy = (await b.req('POST', `/api/agents/${a.id}/remix`)).data; assert.ok(copy.mine); assert.notEqual(copy.id, a.id); assert.equal(copy.callsYou, null); assert.equal(copy.checkin, null)
  const chat = await b.conv({ agent: a.id }); await c.req('PATCH', `/api/agents/${a.id}`, { shared: false })
  assert.match((await b.say(chat, 'hello?')).text, /no longer shared/)
})
test('@ brings another agent into the chat, @everyone brings in several, and the chat keeps its own agent', async () => {
  const c = await Client.guest(), chai = await make(c), wala = await make(c, { name: 'Chai Wala' }), gym = await make(c, { name: 'Gym' }), id = await c.conv({ agent: chai.id })
  state.chat = b => ({ text: 'I am ' + b.messages[0].content.match(/You are (.+?),/)[1] })
  assert.equal((await c.say(id, '@chai wala what now')).agent, wala.id); assert.equal((await c.say(id, 'and you?')).agent, chai.id)
  const all = await c.say(id, '@everyone tea or coffee?'); assert.equal(all.events.filter(e => e.type === 'message').length, 2); assert.match(system(), /OTHER AGENTS HAVE JUST ANSWERED[\s\S]*I am/)
  const saved = (await c.req('GET', `/api/conversations/${id}`)).data
  assert.deepEqual(new Set(saved.messages.slice(-3).map((m: any) => m.agent_id)), new Set([chai.id, wala.id, gym.id])); assert.equal(saved.agent_id, chai.id)
})
test('a check-in runs once at its time, speaks first, and is not saved as something the user said', async () => {
  const c = await Client.guest(), day = Date.UTC(2027, 0, 4, 2, 31), now = indiaNow(day) // Monday 08:01 in India
  const a = await make(c, { checkin: { time: '08:00', days: [now.day], about: 'my run', ring: false } }), later = await make(c, { name: 'Later', checkin: { time: '09:00', days: [now.day], about: 'lunch', ring: false } })
  await db.q('update agents set checkin_last=null where id = any($1)', [[a.id, later.id]])
  state.chat = () => ({ text: 'Did you run today?' })
  await checkins(day); await checkins(day + 60_000)
  assert.match(system(), /CHECK-IN:/)
  const list = (await c.req('GET', '/api/conversations')).data; assert.equal(list.length, 1); assert.equal(list[0].agent_id, a.id)
  const said = (await c.req('GET', `/api/conversations/${list[0].id}`)).data.messages; assert.deepEqual(said.map((m: any) => [m.role, m.content]), [['assistant', 'Chai?'], ['assistant', 'Did you run today?']])
  assert.equal((await claimCheckins(day + 5 * 36e5)).length, 0, 'one that is hours late is skipped')
})
test('editing and deleting an agent, with chats kept', async () => {
  const c = await Client.guest(), a = await make(c), id = await c.conv({ agent: a.id })
  assert.equal((await c.req('PUT', `/api/agents/${a.id}`, draft({ name: 'Kahwa' }))).data.name, 'Kahwa'); assert.equal((await c.req('POST', '/api/agents', draft({ name: ' ' }))).status, 400); assert.equal((await c.req('POST', '/api/agents', draft({ face: { head: 99 } }))).status, 400)
  assert.equal((await c.req('DELETE', `/api/agents/${a.id}`)).status, 200); assert.equal((await c.req('GET', `/api/agents/${a.id}`)).status, 404)
  state.chat = b => b.response_format ? { json: { agent: 'daily', also: [], reason: '' } } : { text: 'hello' }
  assert.equal((await c.say(id, 'hi')).agent, 'daily')
})
test('signing in keeps the agents and memories a guest made', async () => {
  await Client.member('keeper@example.com'); const g = await Client.guest(), a = await make(g); await g.req('POST', `/api/agents/${a.id}/memories`, { text: 'Likes ginger' })
  await g.req('POST', '/api/login', { email: 'keeper@example.com', password: 'password123' })
  assert.equal((await g.req('GET', '/api/agents')).data[0].id, a.id); assert.equal((await g.req('GET', `/api/agents/${a.id}/memories`)).data[0].text, 'Likes ginger')
})
