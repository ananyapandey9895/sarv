import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { config } from './config.ts'
import { errText, log } from './log.ts'

type Row = Record<string, any>
let run: (sql: string, params?: unknown[]) => Promise<Row[]>
let closeFn: () => Promise<void> = async () => {}

const SCHEMA = `
create table if not exists users(
  id text primary key, email text unique, name text not null default 'Guest', pass_hash text, is_guest boolean not null default true,
  phone text unique, pin_hash text, prefs jsonb not null default '{}', created timestamptz not null default now());
create table if not exists sessions(token_hash text primary key, user_id text not null references users(id) on delete cascade, expires timestamptz not null);
create table if not exists resets(token_hash text primary key, user_id text not null references users(id) on delete cascade, created timestamptz not null default now(), expires timestamptz not null);
create table if not exists conversations(
  id text primary key, user_id text not null references users(id) on delete cascade, agent_id text not null default 'auto', pinned boolean not null default false,
  title text not null default 'New conversation', language text not null default 'auto', location jsonb, created timestamptz not null default now(), updated timestamptz not null default now());
create index if not exists conv_user on conversations(user_id, updated desc);
create table if not exists messages(
  id text primary key, seq bigserial, conversation_id text not null references conversations(id) on delete cascade, role text not null, agent_id text, channel text not null default 'web',
  content text not null, cards jsonb not null default '[]', feedback int, created timestamptz not null default now());
create index if not exists msg_conv on messages(conversation_id, seq);
create table if not exists files(
  id text primary key, conversation_id text not null references conversations(id) on delete cascade, message_id text references messages(id) on delete cascade, name text not null, content text not null, cut boolean not null default false, created timestamptz not null default now());
create index if not exists files_conv on files(conversation_id, created);
create table if not exists contacts(
  conversation_id text not null references conversations(id) on delete cascade, phone text not null, name text not null, source text not null, primary key(conversation_id, phone));
create table if not exists actions(
  id text primary key, user_id text not null references users(id) on delete cascade, conversation_id text references conversations(id) on delete cascade,
  payload jsonb not null, status text not null default 'pending', created timestamptz not null default now(), expires timestamptz not null);
create table if not exists calls(
  id text primary key, user_id text references users(id) on delete cascade, conversation_id text references conversations(id) on delete set null, agent_id text,
  provider text not null, provider_sid text, mode text not null, direction text not null, to_number text, to_name text, status text not null default 'created', error text,
  token_hash text, payload jsonb not null default '{}', transcript jsonb not null default '[]', summary jsonb, created timestamptz not null default now(), ended timestamptz);
create index if not exists calls_user on calls(user_id, created desc);
create table if not exists reminders(id text primary key, user_id text not null references users(id) on delete cascade, text text not null, due timestamptz not null, done boolean not null default false);
create table if not exists agents(
  id text primary key, user_id text not null references users(id) on delete cascade, name text not null, tagline text not null default '', tone text not null, instructions text not null, greeting text not null,
  prompts jsonb not null default '[]', skills jsonb not null default '[]', voice text, calls_you text, face jsonb not null, call_playbook jsonb not null default '{}', shared boolean not null default false, checkin jsonb, checkin_last text,
  created timestamptz not null default now(), updated timestamptz not null default now());
create index if not exists agents_user on agents(user_id, updated desc);
create table if not exists memories(id text primary key, agent_id text not null references agents(id) on delete cascade, user_id text not null references users(id) on delete cascade, text text not null, created timestamptz not null default now());
create index if not exists memories_of on memories(agent_id, user_id);
create table if not exists metrics(id bigserial primary key, user_id text references users(id) on delete cascade, agent_id text, kind text not null, name text, ms int, ok boolean, channel text, created timestamptz not null default now());
create table if not exists investigations(
  id text primary key, user_id text not null references users(id) on delete cascade,
  conversation_id text references conversations(id) on delete set null,
  agent_id text, goal text not null, language text not null default 'auto',
  max_calls int not null default 5, status text not null default 'draft',
  candidates jsonb not null default '[]', report jsonb, error text,
  created timestamptz not null default now(), updated timestamptz not null default now(),
  approved_at timestamptz, completed_at timestamptz
);
create index if not exists investigations_user on investigations(user_id, updated desc);
`

export async function initDb(dir = config.dataDir) {
  if (config.databaseUrl) {
    const pg = (await import('pg')).default
    const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 })
    // Hosted databases drop idle connections. The pool opens a new one, but without this listener the server would stop.
    pool.on('error', e => log('warn', 'db.connection', { e: errText(e) }))
    run = async (s, p) => (await pool.query(s, p as any[])).rows
    closeFn = () => pool.end()
    await pool.query(SCHEMA)
  } else {
    const { PGlite } = await import('@electric-sql/pglite')
    const open = async () => {
      if (dir !== 'memory://') mkdirSync(dir, { recursive: true })
      const lite = new PGlite(dir)
      await lite.exec(SCHEMA) // forces init; throws here if the data dir is corrupt
      return lite
    }
    let lite
    try { lite = await open() }
    catch (e) {
      // A hard-killed process can leave the embedded database half-written. Set it aside and start fresh so the app still boots.
      if (dir === 'memory://' || !existsSync(dir)) throw e
      const backup = `${dir}.corrupt-${Date.now()}`
      log('error', 'db.corrupt.reset', { dir, backup, e: String(e).slice(0, 160) })
      renameSync(dir, backup)
      lite = await open()
    }
    run = async (s, p) => (await lite!.query(s, p as any[])).rows as Row[]
    closeFn = () => lite!.close()
  }
  await migrate()
}
/** The vehicle agent used to have the id "auto", which also means "no agent chosen yet". Safe to run again. */
export async function migrate() {
  await q(`alter table agents add column if not exists call_playbook jsonb not null default '{}'`)
  await q(`update agents set call_playbook=jsonb_build_object('goal','', 'questions', jsonb_build_array(), 'share', jsonb_build_array(), 'stopConditions', jsonb_build_array('The person asks not to be called again.', 'The purpose is complete or the person is unavailable.'), 'success','') where call_playbook='{}'::jsonb`)
  await q(`alter table investigations add column if not exists agent_name text not null default 'Yapper', add column if not exists brief jsonb, add column if not exists location jsonb,
    add column if not exists find boolean not null default true, add column if not exists record boolean not null default false, add column if not exists stopped boolean not null default false`)
  await q(`alter table calls add column if not exists investigation_id text references investigations(id) on delete set null`)
  await q(`create index if not exists calls_investigation on calls(investigation_id)`)
  await q(`update conversations c set agent_id='vehicle' where agent_id='auto' and exists(select 1 from messages m where m.conversation_id=c.id and m.agent_id='auto')`)
  await q(`update messages set agent_id='vehicle' where agent_id='auto'`)
  await q(`update metrics set agent_id='vehicle' where agent_id='auto'`)
}
export const q = <T = Row>(sql: string, params: unknown[] = []) => run(sql, params) as Promise<T[]>
export const one = async <T = Row>(sql: string, params: unknown[] = []) => (await q<T>(sql, params))[0] as T | undefined
export const closeDb = () => closeFn()
export const id = () => randomUUID()

export const metric = (m: { user?: string; agent?: string; kind: string; name?: string; ms?: number; ok?: boolean; channel?: string }) =>
  q('insert into metrics(user_id,agent_id,kind,name,ms,ok,channel) values($1,$2,$3,$4,$5,$6,$7)',
    [m.user ?? null, m.agent ?? null, m.kind, m.name ?? null, m.ms == null ? null : Math.round(m.ms), m.ok ?? true, m.channel ?? 'web']).catch(() => {})

/** Deletes old transcripts, expired sessions and stale guests. */
export async function sweep() {
  await q('delete from sessions where expires < now()')
  await q(`delete from resets where created < now() - interval '1 day'`)
  await q(`delete from conversations where updated < now() - make_interval(days => $1::int)`, [config.retentionDays])
  await q(`delete from calls where created < now() - make_interval(days => $1::int)`, [config.retentionDays])
  await q(`delete from investigations where updated < now() - make_interval(days => $1::int)`, [config.retentionDays])
  await q(`update actions set status='expired' where status='pending' and expires < now()`)
  await q(`delete from users u where is_guest and phone is null and created < now() - interval '7 days'
    and not exists(select 1 from sessions s where s.user_id=u.id) and not exists(select 1 from conversations c where c.user_id=u.id) and not exists(select 1 from agents a where a.user_id=u.id) and not exists(select 1 from investigations i where i.user_id=u.id)`)
}
