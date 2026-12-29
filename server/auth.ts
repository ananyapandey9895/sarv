import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { id, one, q } from './db.ts'
const scrypt = promisify(_scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>

export interface User { id: string; email: string | null; name: string; is_guest: boolean; phone: string | null; pin_hash: string | null; prefs: Record<string, any> }
export const COOKIE = 'cm_session'
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export const token = () => randomBytes(24).toString('base64url')

export async function hashSecret(p: string) { const s = randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 32)).toString('hex') }
export async function checkSecret(p: string, stored: string | null) {
  const [s, h] = (stored ?? '00:' + '0'.repeat(64)).split(':')
  const ok = timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex'))
  return ok && !!stored
}
export async function createSession(userId: string) {
  const t = token()
  await q(`insert into sessions values($1,$2,now() + interval '30 days')`, [sha(t), userId])
  return t
}
export const userFromToken = (t?: string) => t
  ? one<User>('select u.* from sessions s join users u on u.id=s.user_id where s.token_hash=$1 and s.expires>now()', [sha(t)]) : Promise.resolve(undefined)
export async function createGuest(name = 'Guest') {
  return (await one<User>('insert into users(id,name) values($1,$2) returning *', [id(), name]))!
}
export const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, isGuest: u.is_guest, phone: u.phone, hasPin: !!u.pin_hash, prefs: u.prefs })
/** Signing in keeps everything a guest made. */
export async function moveGuest(guestId: string, userId: string) {
  for (const t of ['conversations', 'agents', 'memories', 'investigations']) await q(`update ${t} set user_id=$1 where user_id=$2`, [userId, guestId])
}
