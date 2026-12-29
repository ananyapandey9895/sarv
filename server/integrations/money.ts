import { z } from 'zod'
import { config, USER_AGENT } from '../config.ts'
import { cached } from '../tools/geo.ts'
import { registerTool } from '../tools/registry.ts'

export async function convert(amount: number, from: string, to: string) {
  if (from === to) return { rate: 1, result: amount, date: new Date().toISOString().slice(0, 10) }
  const j = await cached(`fx:${from}${to}`, 36e5, async () => {
    const r = await fetch(`${config.exchangeUrl}/v1/latest?base=${from}&symbols=${to}`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(10_000) })
    if (r.status === 404 || r.status === 422) throw new Error(`No rate is published for ${from} to ${to}.`)
    if (!r.ok) throw new Error(`The exchange rate service returned ${r.status}`)
    return r.json() as Promise<{ date: string; rates: Record<string, number> }>
  })
  const rate = j.rates?.[to]
  if (!rate) throw new Error(`No rate is published for ${from} to ${to}.`)
  return { rate, result: +(amount * rate).toFixed(2), date: j.date }
}
const code = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code.')
registerTool({
  name: 'convert_currency', label: 'Checking the exchange rate', common: true, skill: 'money', source: { name: 'Exchange rates', for: 'Daily reference rates, from Frankfurter', missing: () => [] },
  description: 'Convert money between currencies at the latest daily reference rate.', schema: z.object({ amount: z.number().positive().max(1e12), from: code, to: code }),
  run: async a => ({ data: { ...a, ...await convert(a.amount, a.from, a.to), source: 'Frankfurter, daily reference rates', note: 'A bank or card will charge a little more. Mention the date.' } }),
})

/** Plain arithmetic with + - * / ^ % and brackets. It never runs code. */
export function calculate(text: string): number {
  const t = text.replace(/[,₹\s]/g, '').replace(/×/g, '*').replace(/÷/g, '/').match(/\d+(?:\.\d+)?|\.\d+|[-+*/^()%]|./g) ?? []
  let i = 0
  const eat = (x: string) => t[i] === x && !!++i
  const sum = (): number => { let v = term(); for (;;) if (eat('+')) v += term(); else if (eat('-')) v -= term(); else return v }
  const term = (): number => { let v = sign(); for (;;) if (eat('*')) v *= sign(); else if (eat('/')) v /= sign(); else return v }
  const sign = (): number => eat('-') ? -sign() : eat('+') ? sign() : power()
  const power = (): number => { let v = atom(); while (eat('%')) v /= 100; return eat('^') ? v ** sign() : v }
  const atom = (): number => { if (eat('(')) { const v = sum(); if (!eat(')')) throw new Error('A bracket is not closed.'); return v } const n = t[i++]; if (!/^\.?\d/.test(n ?? '')) throw new Error('That is not plain arithmetic.'); return Number(n) }
  const v = sum()
  if (i < t.length) throw new Error('That is not plain arithmetic.')
  if (!Number.isFinite(v)) throw new Error('That has no finite answer.')
  return +v.toPrecision(12)
}
registerTool({
  name: 'calculate', label: 'Doing the maths', common: true, skill: 'money', description: 'Exact arithmetic for bills, splits, percentages and unit prices. 18% means 0.18, so write 500*18% for 18% of 500.',
  schema: z.object({ expression: z.string().min(1).max(300).describe('e.g. "(1250+340)*1.18/4"') }), run: async a => ({ data: { expression: a.expression, result: calculate(a.expression) } }),
})
