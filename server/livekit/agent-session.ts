import { type RemoteAudioTrack, type RemoteParticipant, Room, RoomEvent, TrackKind } from '@livekit/rtc-node'
import { AccessToken } from 'livekit-server-sdk'
import { config } from '../config.ts'
import { one } from '../db.ts'
import { log } from '../log.ts'
import { attach, type CallRow } from '../telephony/service.ts'
import { roomFor } from './provider.ts'
import { AUDIO_CFG, LivekitBridge } from './transport.ts'

/**
 * Joins the call's LiveKit room from this same server process and runs the Sarvam brain over it.
 * Keeps everything in one process, so a plain `npm start` powers real phone calls — no separate worker.
 */
export async function joinAsAgent(callId: string) {
  const call = await one<CallRow>('select * from calls where id=$1', [callId])
  if (!call) return log('warn', 'livekit.join.nocall', { callId })

  const roomName = roomFor(callId)
  const at = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { identity: `yapper-agent-${callId}`, ttl: '1h' })
  at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true })
  const room = new Room()
  await room.connect(config.livekit.url, await at.toJwt(), { autoSubscribe: true, dynacast: false })

  const bridge = new LivekitBridge(room)
  await bridge.publish()
  // Defer the greeting: the agent joins while the phone is still ringing, so hold the opening line
  // until the call is actually answered. A SIP participant publishes audio during ringing (to carry
  // the ringback tone), so the audio track alone isn't "answered" — we key off its sip.callStatus
  // flipping to "active". Softphone/browser participants have no sip.callStatus, so for them the
  // audio track arriving is answer enough.
  const live = await attach(call, bridge.transport, AUDIO_CFG, { deferGreet: true })
  bridge.played = id => live.session.played(id)

  const hear = (track: RemoteAudioTrack) => bridge.listen(track, b64 => live.session.audio(b64))
  const answered = (p: RemoteParticipant) => (p.attributes?.['sip.callStatus'] ?? 'active') === 'active'
  const greetIfAnswered = (p: RemoteParticipant) => { if (answered(p)) live.greet() }
  // The callee may already be in the room (and may already have answered).
  for (const p of room.remoteParticipants.values()) {
    for (const pub of p.trackPublications.values())
      if (pub.track && pub.kind === TrackKind.KIND_AUDIO) hear(pub.track as RemoteAudioTrack)
    greetIfAnswered(p)
  }
  room.on(RoomEvent.TrackSubscribed, ((track: RemoteAudioTrack, _pub: unknown, p: RemoteParticipant) => { if (track.kind === TrackKind.KIND_AUDIO) { hear(track); greetIfAnswered(p) } }) as never)
  room.on(RoomEvent.ParticipantAttributesChanged, ((_changed: unknown, p: RemoteParticipant) => greetIfAnswered(p)) as never)
  room.on(RoomEvent.Disconnected, () => live.session.close())
  room.on(RoomEvent.ParticipantDisconnected, () => { if (room.remoteParticipants.size === 0) live.session.close() })
  log('info', 'livekit.join.attached', { call: callId })
}
