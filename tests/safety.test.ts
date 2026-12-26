import assert from 'node:assert/strict'
import { test } from 'node:test'
process.env.CALLMATE_NO_DOTENV = '1'
const s = await import('../server/orchestrator/safety.ts')
const { twilioSignature } = await import('../server/telephony/providers.ts')
const { normPhone } = await import('../server/tools/geo.ts')
const { priceIn } = await import('../server/tools/web.ts')
const { emi } = await import('../server/tools/registry.ts')
const { detectLang } = await import('../server/sarvam/languages.ts')
const { speakable } = await import('../server/sarvam/speech.ts')

const guard = (text: string, allowed: string[] = [], size = 3) => { let o = ''; const g = new s.PhoneGuard(new Set(allowed), t => { o += t }); for (let i = 0; i < text.length; i += size) g.push(text.slice(i, i + size)); g.end(); return o }

test('unsourced phone numbers are removed at any streaming chunk size', () => {
  for (const size of [1, 2, 3, 5, 11, 500]) {
    for (const n of ['9876543210', '+91 98765 43210', '98765-43210', '0120-2400222', '(0120) 240 0222', '1800-111-2222'])
      for (const t of [`Call ${n}, now`, `Call ${n}. Now`, `Call ${n}`, `Sharma,${n}!`]) assert.match(guard(t, [], size), /not verified/, `${t} @${size}`)
    assert.equal(guard('Call +91 98765 43210, now', ['9876543210'], size), 'Call +91 98765 43210, now')
    for (const ok of ['Rent is ₹20,000 - 25,000', 'Budget 20000-25000', 'on 2026-12-26', 'on 26-12-2026', 'from 2024-2025', 'EMI ₹26,035 on ₹30,00,000 at 8.5%', '₹25000000 total', 'PIN 201309', 'Dial 112 or 108']) assert.equal(guard(ok, [], size), ok)
  }
})
test('emergencies are caught in several languages without false alarms', () => {
  for (const [t, k] of [['I need an ambulance. Someone is seriously injured.', 'medical'], ['mere papa behosh ho gaye hain', 'medical'], ['एम्बुलेंस चाहिए', 'medical'], ['ஆம்புலன்ஸ் வேண்டும்', 'medical'], ['my kitchen is on fire', 'fire'], ['I want to die', 'selfharm'], ['someone is following me', null], ['How big should my emergency fund be?', null], ['ambulance charges in Delhi?', null], ['2BHK in Noida', null]] as const) assert.equal(s.detectEmergency(t), k, t)
})
test('spoken consent needs a clear yes', () => {
  for (const t of ['yes', 'Yes please', 'haan ji', 'हाँ', 'हां जी', 'go ahead', 'சரி', 'Yes, call them.']) assert.equal(s.consent(t), 'yes', t)
  for (const t of ['no', 'nahi', 'नहीं', 'cancel it', "don't call"]) assert.equal(s.consent(t), 'no', t)
  for (const t of ['yes but what is the rent there?', 'maybe', 'what did you say', 'yesterday I called them']) assert.equal(s.consent(t), null, t)
})
test('Twilio signature matches the published example', () => {
  assert.equal(twilioSignature('https://mycompany.com/myapp.php?foo=1&bar=2', { CallSid: 'CA1234567890ABCDE', Caller: '+14158675309', Digits: '1234', From: '+14158675309', To: '+18005551212' }, '12345'), 'RSOYDt4T1cUTdK1PDd93/VVr8B8=')
})
test('numbers, prices and languages are parsed correctly', () => {
  assert.equal(normPhone('+91-120-240 0222; 0120 999'), '+911202400222'); assert.equal(normPhone('098765 43210'), '+919876543210'); assert.equal(normPhone('1800-180-1551'), '18001801551')
  assert.equal(priceIn('Rent ₹ 22,000 per month')?.value, 22000); assert.equal(priceIn('Rs. 1.2 Cr onwards')?.value, 12000000); assert.equal(priceIn('2 BHK flat'), undefined)
  const e = emi(3_000_000, 8.5, 240); assert.equal(e.emi, 26035); assert.equal(emi(1200, 0, 12).emi, 100)
  assert.equal(detectLang('Mujhe Noida mein ek achha hospital batao'), 'hinglish'); assert.equal(detectLang('मुझे मदद चाहिए'), 'hi'); assert.equal(detectLang('Find a hospital'), 'en'); assert.equal(detectLang('எனக்கு உதவி'), 'ta')
  assert.equal(speakable('**Hi** [Map](http://x.y/z)'), 'Hi Map'); assert.equal(s.sayPhones('Call +919876543210 now'), 'Call 9 8 7 6 5 4 3 2 1 0 now')
  assert.ok(s.isEmergencyNumber('112') && s.isEmergencyNumber('+91 108') && !s.isEmergencyNumber('+911122334108'))
})
