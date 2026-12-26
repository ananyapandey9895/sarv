/** JSON logs. Never pass message text, phone numbers or keys in here. */
export function log(level: 'info' | 'warn' | 'error', event: string, data: Record<string, unknown> = {}) {
  if (process.env.LOG_SILENT) return
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...data })
  level === 'error' ? console.error(line) : console.log(line)
}
export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300)
