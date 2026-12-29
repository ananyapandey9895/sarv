export interface Lang { id: string; label: string; native: string; code: string; tts: { model: string; speaker: string }; script?: RegExp; instruct: string }
const v4 = (speaker: string) => ({ model: 'bulbul:v4-flash', speaker })
/** Bengali and Kannada v4 persona IDs aren't in Sarvam's published text, so those use v3, whose speakers cover all 11 languages. */
const v3 = (speaker: string) => ({ model: 'bulbul:v3', speaker })

export const LANGS: Lang[] = [
  { id: 'en', label: 'English', native: 'English', code: 'en-IN', tts: v4('zarina_en_conversation'), instruct: 'Reply in simple Indian English.' },
  { id: 'hi', label: 'Hindi', native: 'हिन्दी', code: 'hi-IN', tts: v4('aparna_hi_customer'), script: /[\u0900-\u097F]/, instruct: 'Reply in natural spoken Hindi, in Devanagari.' },
  { id: 'hinglish', label: 'Hinglish', native: 'Hinglish', code: 'hi-IN', tts: v4('aparna_hi_customer'), instruct: 'Reply in everyday Hinglish: Hindi mixed with common English words.' },
  { id: 'ta', label: 'Tamil', native: 'தமிழ்', code: 'ta-IN', tts: v4('gokul_ta_narration'), script: /[\u0B80-\u0BFF]/, instruct: 'Reply in natural spoken Tamil.' },
  { id: 'te', label: 'Telugu', native: 'తెలుగు', code: 'te-IN', tts: v4('kavitha_te_conversation'), script: /[\u0C00-\u0C7F]/, instruct: 'Reply in natural spoken Telugu.' },
  { id: 'bn', label: 'Bengali', native: 'বাংলা', code: 'bn-IN', tts: v3('ishita'), script: /[\u0980-\u09FF]/, instruct: 'Reply in natural spoken Bengali.' },
  { id: 'mr', label: 'Marathi', native: 'मराठी', code: 'mr-IN', tts: v4('neha_mr_narration'), instruct: 'Reply in natural spoken Marathi.' },
  { id: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ', code: 'kn-IN', tts: v3('ishita'), script: /[\u0C80-\u0CFF]/, instruct: 'Reply in natural spoken Kannada.' },
  { id: 'ml', label: 'Malayalam', native: 'മലയാളം', code: 'ml-IN', tts: v4('sreejith_ml_customer'), script: /[\u0D00-\u0D7F]/, instruct: 'Reply in natural spoken Malayalam.' },
  { id: 'gu', label: 'Gujarati', native: 'ગુજરાતી', code: 'gu-IN', tts: v4('pooja_gu_conversational'), script: /[\u0A80-\u0AFF]/, instruct: 'Reply in natural spoken Gujarati.' },
  { id: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', code: 'pa-IN', tts: v4('anand_pa_customer'), script: /[\u0A00-\u0A7F]/, instruct: 'Reply in natural spoken Punjabi.' },
  { id: 'od', label: 'Odia', native: 'ଓଡ଼ିଆ', code: 'od-IN', tts: v3('ishita'), script: /[଀-୿]/, instruct: 'Reply in natural spoken Odia.' },
]
export const withVoice = (l: Lang, speaker?: string | null): Lang => speaker ? { ...l, tts: v3(speaker) } : l
export const lang = (x?: string | null) => LANGS.find(l => l.id === x) ?? LANGS.find(l => l.code === x)
export const isLangId = (x: string) => x === 'auto' || LANGS.some(l => l.id === x)

const HINGLISH = /\b(hai|hain|mujhe|mera|meri|mere|kya|kaise|kahan|chahiye|batao|bataiye|karo|karna|nahi|nahin|aur|ke|ka|ki|mein|koi|accha|achha|paas|hoon|raha|rahi|kitna|abhi)\b/gi
/** Local detection from script and common Hinglish words. No network call. */
export function detectLang(text: string, fallback = 'en'): string {
  for (const l of LANGS) if (l.script?.test(text)) return l.id
  if ((text.match(HINGLISH)?.length ?? 0) >= 2) return 'hinglish'
  return /[a-z]/i.test(text) ? 'en' : fallback
}
