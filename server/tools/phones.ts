import { isEmergencyNumber } from '../orchestrator/safety.ts'
import { normPhone } from './geo.ts'

/** Only ordinary Indian numbers can be dialled: no emergency, short or toll-free numbers. */
export const callable = (raw?: string | null) => { const p = normPhone(raw ?? undefined); return p && /^\+91[1-9]\d{9}$/.test(p) && !isEmergencyNumber(p) ? p : undefined }

const NUMBER = /(?<![\d+])(?:(?:\+|00)?91[ -]?|0)?([6-9]\d{4}[ -]?\d{5}|[1-9]\d{9}|[1-9]\d{1,3}[ -]\d{3,4}[ -]?\d{3,4})(?!\d)/g
/** Phone numbers written in a text. Stricter than the chat's number guard: a wrong digit here would ring a stranger, so a number never runs on into the next line, list item or price. */
export function numbersIn(text: string): string[] {
  const out = new Set<string>()
  for (const line of text.split(/[\n,;|/]/)) for (const m of line.matchAll(NUMBER)) {
    if (/^\d*00[ -]\d*00$/.test(m[1])) continue // a price range
    const p = callable(m[1])
    if (p) out.add(p)
  }
  return [...out]
}
