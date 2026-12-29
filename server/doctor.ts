/** Makes one small real request to each configured service. Never prints keys. Places no calls. */
import { config } from './config.ts'
import { wikipedia } from './integrations/knowledge.ts'
import { convert } from './integrations/money.ts'
import { chat } from './sarvam/llm.ts'
import { LANGS } from './sarvam/languages.ts'
import { transcribe, translate, tts } from './sarvam/speech.ts'
import { missingTelephony, provider, twilioAuth } from './telephony/providers.ts'
import { findPlaces, geocode, weather } from './tools/geo.ts'
import { jobs, mandi, webSearch } from './tools/web.ts'

const check = async (name: string, on: boolean, f: () => Promise<string>) => {
  if (!on) return `–  ${name}: not configured`
  const t = Date.now()
  try { return `✓  ${name}: ${await f()} (${Date.now() - t} ms)` } catch (e) { process.exitCode = 1; return `✗  ${name}: ${(e as Error).message}` }
}
const S = !!config.sarvam.key, noida = { lat: 28.627, lon: 77.365, label: 'Noida' }
const tool = { type: 'function' as const, function: { name: 'get_time', description: 'Get the time in a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } } }
const lines = await Promise.all([
  check('Sarvam chat', S, async () => (await chat({ messages: [{ role: 'user', content: 'Say namaste in one word.' }], effort: 'none', maxTokens: 30 })).content.slice(0, 40)),
  ...[config.sarvam.chatModel, config.sarvam.voiceModel].map(model => check(`Sarvam tools (${model})`, S, async () => { const r = await chat({ model, messages: [{ role: 'user', content: 'What time is it in Pune? Use the tool.' }], tools: [tool], effort: 'low', maxTokens: 400 }); if (!r.toolCalls[0]) throw new Error('no tool call returned'); JSON.parse(r.toolCalls[0].function.arguments); return 'tool call received' })),
  check('Sarvam speech round trip', S, async () => { const a = await tts('नमस्ते, मुझे अस्पताल जाना है।', 'hi'); return `heard "${(await transcribe(a, 'audio/mpeg', 'hi')).text}"` }),
  ...LANGS.filter(l => l.id !== 'hinglish').map(l => check(`Voice ${l.label}`, S, async () => `${(await tts(l.native, l.id)).length} bytes`)),
  check('Sarvam translate', S, () => translate('Where is the hospital?', 'ta')),
  check('OpenStreetMap', true, async () => (await geocode('Sector 62, Noida'))?.label ?? 'no result'),
  check(config.googleKey ? 'Google Places' : 'Places (OpenStreetMap)', true, async () => { const r = await findPlaces('hospital', noida); return `${r.places.length} hospitals, ${r.places.filter(p => p.phone).length} with phone, from ${r.source}` }),
  check('Open-Meteo', true, async () => `${(await weather(noida)).current.temperature_2m}°C`),
  check('Tavily', !!config.tavilyKey, async () => `${(await webSearch('2BHK rent Noida Sector 62')).length} results`),
  check('Wikipedia', true, async () => (await wikipedia('Hampi'))[0]?.title ?? 'no result'),
  check('Exchange rates', true, async () => `1 USD = ₹${(await convert(1, 'USD', 'INR')).result}`),
  check('Adzuna', !!config.adzuna.key, async () => `${(await jobs('software', 'Bangalore', false)).length} jobs`),
  check('Mandi prices', !!config.dataGovKey, async () => `${(await mandi('Uttar Pradesh', 'Onion')).length} rows`),
  check('Twilio account', !!config.twilio.sid, async () => { const r = await fetch(`${config.twilio.base}/2010-04-01/Accounts/${config.twilio.sid}.json`, { headers: { authorization: twilioAuth() } }); if (!r.ok) throw new Error(`status ${r.status}`); const j = await r.json() as any; return `${j.status}, ${j.type}` }),
  Promise.resolve(provider() ? `✓  Phone calling: ready on ${provider()!.name}` : `–  Phone calling: missing ${missingTelephony().join(', ') || 'https PUBLIC_URL'}`),
])
console.log(lines.join('\n'))
