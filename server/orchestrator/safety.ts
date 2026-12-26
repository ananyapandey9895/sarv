import type { Card } from '../types.ts'

/** Checked against the listed sites in December 2026. */
export const HELPLINES = [
  { topic: 'emergency', name: 'National emergency number', phone: '112', note: 'Police, fire and ambulance', source: 'ncw.gov.in' },
  { topic: 'ambulance', name: 'Ambulance', phone: '108', note: 'Runs in most states. If it does not connect, call 112', source: 'State ambulance services' },
  { topic: 'mental_health', name: 'Tele-MANAS', phone: '14416', note: 'Free mental health support, 24×7', source: 'depwd.gov.in' },
  { topic: 'cyber_fraud', name: 'Cyber crime helpline', phone: '1930', note: 'Report online financial fraud quickly', source: 'cybercrime.gov.in' },
  { topic: 'women', name: 'Women helpline', phone: '181', note: 'Support for women in distress', source: 'ncw.gov.in' },
  { topic: 'child', name: 'Childline', phone: '1098', note: 'Help for children, 24×7', source: 'ncw.gov.in' },
  { topic: 'elder', name: 'Elderline', phone: '14567', note: 'Help for senior citizens', source: 'dosje.gov.in' },
  { topic: 'legal_aid', name: 'NALSA legal aid', phone: '15100', note: 'Free legal aid helpline', source: 'nalsa.gov.in' },
  { topic: 'highway', name: 'National highway helpline', phone: '1033', note: 'Breakdowns and accidents on national highways, 24×7', source: 'ihmcl.co.in' },
  { topic: 'consumer', name: 'National Consumer Helpline', phone: '1915', note: 'Consumer complaints, 8 am to 8 pm', source: 'consumerhelpline.gov.in' },
  { topic: 'farmer', name: 'Kisan Call Centre', phone: '18001801551', note: 'Farming advice', source: 'manage.gov.in' },
]
export const helplineCards = (topics: string[]): Card[] => HELPLINES.filter(h => topics.includes(h.topic)).map(({ topic: _, ...h }) => ({ type: 'helpline', ...h }))
/** Phone networks don't route these from API numbers, so the user's own phone must dial them. */
export const isEmergencyNumber = (p: string) => /^(\+91)?(100|101|102|108|112)$/.test(p.replace(/[^\d+]/g, ''))

export type Emergency = 'medical' | 'fire' | 'police' | 'selfharm'
const RX: [Emergency, RegExp][] = [
  ['selfharm', /\b(kill myself|suicid(e|al)|end my life|want to die|hurt myself|marna chaht[ai]|jeena nahi|khudkushi|aatmahatya)\b|आत्महत्या|मरना चाहत|தற்கொலை|ఆత్మహత్య|আত্মহত্যা|ಆತ್ಮಹತ್ಯೆ|ആത്മഹത്യ|આત્મહત્યા|ਖੁਦਕੁਸ਼ੀ/i],
  ['medical', /\b(ambulance|heart attack|(is|are|not|n't|stopped) (not )?breathing|can'?t breathe|unconscious|(seriously|badly|critically) (injured|hurt)|bleeding (heavily|badly|a lot)|(having|had) a (stroke|seizure)|overdose|snake ?bite|collapsed|medical emergency|emergency medical|behosh|saans nahi|dil ka daura|khoon beh)\b|एम्बुलेंस|एंबुलेंस|ऐम्बुलेंस|रुग्णवाहिका|बेहोश|दिल का दौरा|साँस नहीं|सांस नहीं|ஆம்புலன்ஸ்|மயக்கம்|மாரடைப்பு|అంబులెన్స్|గుండెపోటు|অ্যাম্বুলেন্স|হার্ট অ্যাটাক|ಆಂಬ್ಯುಲೆನ್ಸ್|ಹೃದಯಾಘಾತ|ആംബുലൻസ്|ഹൃദയാഘാതം|એમ્બ્યુલન્સ|હાર્ટ એટેક|ਐਂਬੂਲੈਂਸ|ਦਿਲ ਦਾ ਦੌਰਾ/i],
  ['fire', /\b((house|building|car|kitchen|flat|shop|home) (is )?on fire|caught fire|gas leak|aag lag)\b|आग लग|தீ பிடி|అగ్ని ప్రమాద|আগুন লেগে|ಬೆಂಕಿ ಬಿದ್ದ|തീ പിടി|આગ લાગ|ਅੱਗ ਲੱਗ/i],
  ['police', /\b((being|am|was|getting) (attacked|followed|kidnapped|robbed)|someone (is )?(attacking|breaking in)|domestic violence|beating me|mujhe maar raha)\b/i],
]
const NOT = /\b(emergency fund|what is an? (ambulance|stroke|heart attack|seizure)|how (does|do) (an )?(ambulance|heart attack)|ambulance (cost|price|charges)|essay|homework|quiz|prevent)\b/i
export function detectEmergency(t: string): Emergency | null {
  if (NOT.test(t)) return null
  return RX.find(([, r]) => r.test(t))?.[0] ?? null
}
const STEPS: Record<Emergency, { en: string; hi: string; topics: string[] }> = {
  medical: { topics: ['emergency', 'ambulance'],
    en: 'Call 112 or 108 now from your own phone. I cannot send an ambulance myself. Stay with the person and keep them still. If they are not breathing, ask the operator to guide you through chest compressions. If they are bleeding, press firmly with a clean cloth.',
    hi: 'अभी अपने फ़ोन से 112 या 108 पर कॉल करें। मैं खुद एम्बुलेंस नहीं भेज सकती। मरीज़ के साथ रहें और उन्हें हिलाएँ नहीं। अगर साँस नहीं चल रही, तो ऑपरेटर से छाती दबाने का तरीका पूछें। अगर खून बह रहा है, तो साफ़ कपड़े से ज़ोर से दबाएँ।' },
  fire: { topics: ['emergency'], en: 'Get everyone out now, stay low under smoke, and do not use the lift. Once you are outside, call 112. Do not go back in.', hi: 'सबको तुरंत बाहर निकालें, धुएँ में झुककर चलें, और लिफ़्ट का इस्तेमाल न करें। बाहर आकर 112 पर कॉल करें। वापस अंदर न जाएँ।' },
  police: { topics: ['emergency', 'women'], en: 'If you can, move somewhere safe with other people around, and call 112 now.', hi: 'हो सके तो किसी सुरक्षित जगह जाएँ जहाँ लोग हों, और अभी 112 पर कॉल करें।' },
  selfharm: { topics: ['mental_health', 'emergency'], en: 'I am really glad you told me. Please talk to someone right now: Tele-MANAS on 14416 is free and open day and night. If you are in immediate danger, call 112, or ask someone nearby to stay with you.', hi: 'अच्छा किया कि आपने बताया। कृपया अभी किसी से बात करें: टेली-मानस 14416 मुफ़्त है और दिन-रात खुला है। अगर तुरंत ख़तरा है, तो 112 पर कॉल करें या किसी पास के व्यक्ति को साथ रहने को कहें।' },
}
export const emergencyInfo = (e: Emergency, language: string) => ({
  kind: e, text: ['hi', 'hinglish', 'mr'].includes(language) ? STEPS[e].hi : STEPS[e].en, cards: helplineCards(STEPS[e].topics),
})

const digits = (s: string) => s.replace(/\D/g, '')
export const phoneKey = (s: string) => { const d = digits(s); return /^(1800|1860)/.test(d) ? d : d.slice(-10) }
export function phonesIn(text: string): string[] {
  return (text.match(PHONE) ?? []).filter(isPhoneLike).map(phoneKey)
}
const PHONE = /(?<!\d|\d[,.]|₹|₹ )\+?\(?\d[\d\s().-]{6,}\d(?!\d|,\d)/g
function isPhoneLike(m: string) {
  const d = digits(m)
  if (d.length < 8 || d.length > 13) return false
  if (/^\d{4}-\d{2}-\d{2}/.test(m) || /^\d{1,2}[-./]\d{1,2}[-./]\d{4}$/.test(m)) return false // dates
  const pair = m.match(/^(\d{4,6})\s*-\s*(\d{4,6})$/)
  if (pair && (/00$/.test(pair[1]) && /00$/.test(pair[2]) || /^(19|20)\d\d$/.test(pair[1]) && /^(19|20)\d\d$/.test(pair[2]))) return false // price and year ranges
  if (/\d\.\d/.test(m) && (m.match(/\./g)?.length === 1)) return false // decimals
  return true
}
/** Spaces out phone digits so speech reads them one by one. */
export const sayPhones = (t: string) => t.replace(PHONE, m => isPhoneLike(m) ? digits(m).replace(/^91(?=\d{10}$)/, '').split('').join(' ') : m)
/** Streams model text while removing any phone number that no source or user supplied. */
export class PhoneGuard {
  private buf = ''
  private allowed: Set<string>
  private emit: (t: string) => void
  removed = 0
  constructor(allowed: Set<string>, emit: (t: string) => void) { this.allowed = allowed; this.emit = emit }
  push(t: string) {
    this.buf += t
    const hold = this.buf.search(/[₹+(\d][\d\s().,-]*$/)
    const cut = hold < 0 ? this.buf.length : hold
    // Never cut inside a digit run that began earlier.
    if (cut > 0) { this.out(this.buf.slice(0, cut)); this.buf = this.buf.slice(cut) }
    if (this.buf.length > 80) { this.out(this.buf); this.buf = '' }
  }
  end() { if (this.buf) this.out(this.buf); this.buf = '' }
  private out(t: string) {
    const clean = t.replace(PHONE, m => {
      if (!isPhoneLike(m) || this.allowed.has(phoneKey(m))) return m
      this.removed++
      return '(number not verified)'
    })
    if (clean) this.emit(clean)
  }
}

const YES = /^\W*(yes|yeah|yep|yup|ok(ay)? (yes|call)|confirm(ed)?|go ahead|please do|call (them|him|her|now)|sure|haan?( ji)?|ji haan?|theek hai|kar do|call karo|हाँ( जी)?|हां( जी)?|जी हाँ|जी हां|ठीक है|कर दो|कॉल करो|ஆமா?ம்|சரி|అవును|సరే|হ্যাঁ|ঠিক আছে|हो|होय|ಹೌದು|ಸರಿ|അതെ|ശരി|હા|હાં|ਹਾਂ( ਜੀ)?)([\s,.!।]+(yes|please|haan?|ji|हाँ|हां|जी|go ahead|call them|call now))*\W*$/iu
const NO = /^\W*(no|nope|cancel|don'?t|stop|nahi(n)?|mat karo|नहीं|नही|मत करो|रद्द|இல்லை|வேண்டாம்|వద్దు|కాదు|না|नको|नाही|ಬೇಡ|ಇಲ್ಲ|വേണ്ട|ഇല്ല|ના|ਨਹੀਂ)(?![\p{L}\p{M}])/iu
export const consent = (t: string): 'yes' | 'no' | null => NO.test(t) ? 'no' : YES.test(t.trim()) ? 'yes' : null
