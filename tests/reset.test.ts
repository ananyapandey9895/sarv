import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client, db, state, until } from './harness.ts'

const link = (m: any) => m.text.match(/http:\/\/yapper\.test\/reset#(\S+)/)![1]
test('a reset link changes the password once and signs out other devices', async () => {
  const old = await Client.member('forgot@example.com'), c = await Client.guest()
  assert.equal((await c.req('POST', '/api/forgot', { email: 'Forgot@example.com' }, { host: 'evil.example' })).status, 200)
  const m = await until(() => state.emails.at(-1), 'email'), token = link(m)
  assert.deepEqual(m.to, ['forgot@example.com']); assert.equal(m.auth, 'Bearer mail-key')
  assert.ok(!(await db.q('select token_hash from resets')).some(r => r.token_hash === token), 'only a hash is stored')
  assert.equal((await c.req('POST', '/api/reset', { token, password: 'short' })).status, 400)
  const r = await c.req('POST', '/api/reset', { token, password: 'new-password-1' }); assert.equal(r.status, 200); assert.equal(r.data.email, 'forgot@example.com')
  assert.equal((await c.req('POST', '/api/session')).data.isGuest, false)
  assert.equal((await old.req('GET', '/api/conversations')).status, 401)
  assert.equal((await c.req('POST', '/api/reset', { token, password: 'new-password-2' })).status, 400)
  const n = await Client.guest()
  assert.equal((await n.req('POST', '/api/login', { email: 'forgot@example.com', password: 'password123' })).status, 401)
  assert.equal((await n.req('POST', '/api/login', { email: 'forgot@example.com', password: 'new-password-1' })).status, 200)
})
test('unknown emails look the same, old links expire, and one inbox gets three emails an hour at most', async () => {
  await Client.member('limit@example.com'); const c = await Client.guest(), sent = state.emails.length
  assert.deepEqual((await c.req('POST', '/api/forgot', { email: 'nobody@example.com' })).data, { ok: true })
  for (let i = 1; i <= 4; i++) { assert.deepEqual((await c.req('POST', '/api/forgot', { email: 'limit@example.com' })).data, { ok: true }); if (i < 4) await until(() => state.emails.length === sent + i, 'email ' + i) }
  await new Promise(r => setTimeout(r, 100)); assert.equal(state.emails.length, sent + 3)
  await db.q(`update resets set expires=now() - interval '1 minute'`)
  assert.equal((await c.req('POST', '/api/reset', { token: link(state.emails.at(-1)), password: 'new-password-1' })).status, 400)
})
