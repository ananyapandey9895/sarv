import { AgentDispatchClient, RoomServiceClient, SipClient } from 'livekit-server-sdk'
import { config } from '../config.ts'
import { log } from '../log.ts'
import type { Provider } from '../telephony/providers.ts'

export const roomFor = (callId: string) => `call-${callId}`
const lk = () => config.livekit
const sip = () => new SipClient(lk().url, lk().apiKey, lk().apiSecret)
const dispatcher = () => new AgentDispatchClient(lk().url, lk().apiKey, lk().apiSecret)
export const rooms = () => new RoomServiceClient(lk().url, lk().apiKey, lk().apiSecret)

/** Tells a waiting agent worker to join this call's room, carrying the one-time claim token. */
export async function dispatchAgent(callId: string, token: string) {
  await dispatcher().createDispatch(roomFor(callId), lk().agentName, { metadata: JSON.stringify({ callId, token }) })
}

/** LiveKit as a telephony provider: an agent worker drives the Sarvam brain, LiveKit SIP carries the call. */
export const livekitProvider: Provider = {
  name: 'livekit', get number() { return lk().number },
  can: { inbound: true, aiOutbound: true, bridge: false, transfer: false, conference: false, whatsapp: false, record: false },
  dialAi: async (to, callId, token) => {
    const room = roomFor(callId)
    // Join the room from this process first, so the agent is in place and listening before the
    // callee answers. It holds its greeting until their audio arrives (see agent-session.ts).
    const { joinAsAgent } = await import('./agent-session.ts')
    await joinAsAgent(callId)
    const p = await sip().createSipParticipant(lk().sipTrunk, to, room, {
      participantIdentity: `sip-${callId}`, participantName: 'Caller',
      fromNumber: lk().number || undefined, playDialtone: true, waitUntilAnswered: false,
    })
    log('info', 'livekit.dialed', { call: callId, room })
    return (p as { participantId?: string }).participantId || room
  },
}

export function livekitReady() {
  return !!(lk().url && lk().apiKey && lk().apiSecret)
}
export function missingLivekit(): string[] {
  const need: [string, string][] = [['LIVEKIT_URL', lk().url], ['LIVEKIT_API_KEY', lk().apiKey], ['LIVEKIT_API_SECRET', lk().apiSecret], ['LIVEKIT_SIP_TRUNK_ID', lk().sipTrunk]]
  return need.filter(([, v]) => !v).map(([k]) => k)
}
