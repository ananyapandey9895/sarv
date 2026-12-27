import { BRAND } from '../shared/brand.ts'
import { config } from './config.ts'
import { errText, log } from './log.ts'

/** How reset links reach people: by email, in this server's own window when it runs on someone's computer, or not at all. */
export const resetBy = (): 'email' | 'log' | null => config.email.key && config.email.from ? 'email' : config.email.logLinks ? 'log' : null

export async function sendReset(to: string, token: string) {
  // The address comes from settings, never from the request, so nobody can point the link at another site.
  // The token sits after the #, which browsers don't send to servers, so it stays out of access logs.
  const link = `${config.appUrl}/reset#${token}`
  if (resetBy() === 'log') return console.log(`\nPassword reset link (works once, for 30 minutes):\n${link}\n`)
  try {
    const r = await fetch(`${config.email.base}/emails`, {
      method: 'POST', signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${config.email.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: config.email.from, to: [to], subject: `Reset your ${BRAND} password`, text: `Open this link to choose a new password:\n\n${link}\n\nIt works once, for 30 minutes. If you didn't ask for this, ignore this email. Your password hasn't changed.` }),
    })
    if (!r.ok) throw new Error(`Email service answered ${r.status}`)
  } catch (e) { log('error', 'reset.email.failed', { e: errText(e) }) }
}
