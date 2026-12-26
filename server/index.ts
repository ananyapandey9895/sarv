import { buildApp } from './app.ts'
import { config } from './config.ts'
import { closeDb } from './db.ts'
import { log } from './log.ts'
const app = await buildApp()
await app.listen({ port: config.port, host: config.host })
log('info', 'server.started', { url: `http://${config.host}:${config.port}`, sarvam: !!config.sarvam.key, telephony: config.telephony || 'off' })
if (!config.sarvam.key) log('warn', 'sarvam.key.missing', { fix: 'Set SARVAM_API_KEY in .env' })
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, async () => { setTimeout(() => process.exit(1), 5000).unref(); await app.close(); await closeDb(); process.exit(0) })
process.on('unhandledRejection', e => log('error', 'unhandled', { e: String(e).slice(0, 300) }))
