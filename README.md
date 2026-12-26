# CallMate AI

Whatever the problem, there is an agent you can talk to. Eleven specialists that people in India can reach by chat, browser voice, phone or WhatsApp, in their own language. Built on Sarvam AI.

## Run it

Needs Node 24 or newer.

```sh
npm install
cp .env.example .env      # add SARVAM_API_KEY at least
npm run doctor            # makes one small real request to each service you configured
npm run build && npm start
```

Open http://localhost:8787. For interface work, run `npm run dev` and `npm run dev:web` side by side and open port 5173.

## Turn on phone calls

1. Get a public https address. For a demo: `brew install cloudflared`, then `cloudflared tunnel --url http://localhost:8787`. Put the address in `PUBLIC_URL`.
2. **Twilio:** set `TELEPHONY_PROVIDER=twilio` and the three `TWILIO_` values. In the Twilio console:
   - On your number, set "A call comes in" to webhook `PUBLIC_URL/telephony/twilio/voice` (POST).
   - Under Voice, Geo permissions, allow India.
   - For WhatsApp, set the sandbox's incoming message webhook to `PUBLIC_URL/telephony/twilio/whatsapp`.
3. **Exotel:** set `TELEPHONY_PROVIDER=exotel` and the `EXOTEL_` values. Ask Exotel to enable the Voicebot applet, then point it at `wss://YOUR_HOST/telephony/exotel/stream/in-YOUR_EXOTEL_STREAM_SECRET`.
4. Restart the server.

A Twilio trial account can only call numbers you have verified with Twilio. Tunnel addresses change on restart, so update `PUBLIC_URL` and the webhooks each time.

| Capability | Twilio | Exotel |
|---|---|---|
| Caller dials in and talks to the AI | Yes | Yes |
| AI rings the user | Yes | Yes |
| AI calls a business for the user, then reports back | Yes | Yes |
| Bridge: ring the user, then connect the business | Yes | Not built |
| Transfer a live call | Yes | Not built |
| Three-way conference with the AI | Not built | Not built |

**Emergency numbers.** Twilio does not carry calls to 112 or 108, so CallMate never tries. It opens the user's own dialler, and never says help is on the way. Twilio's rules for India also require a non-Indian caller number and the recipient's consent.

## How it works

```
Web chat ─┐
Browser voice ─ VoiceSession ─┐
Phone (Twilio, Exotel) ───────┼─ runTurn ─ emergency check ─ router ─ agent(s) ─ tools ─ saved conversation
WhatsApp ─────────────────────┘
```

| Part | Where |
|---|---|
| Agents: instructions, tools, routing words | `server/agents/definitions.ts` |
| Tools and their schemas | `server/tools/registry.ts` |
| Router, turn engine, collaboration | `server/orchestrator/` |
| Emergency detection, phone-number guard, consent | `server/orchestrator/safety.ts` |
| Sarvam chat, speech, translation | `server/sarvam/` |
| Listening, speaking, interruption | `server/voice/session.ts` |
| Calls, PIN, summaries | `server/telephony/` |
| Interface | `web/src/` |

**Add an agent** with one `registerAgent({...})` call. The router, API and interface pick it up.

**Sarvam models:** `sarvam-105b` (chat, routing, summaries), `sarvam-105b-conversations` (live voice), `saaras:v4` (speech to text), `bulbul:v4-flash` and `bulbul:v3` (speech), `mayura:v1` (translation). There was no public Indus developer API in Sarvam's docs in December 2026, so none is used.

## Rules the server enforces

- The model can only prepare a call. A signed-in user approves it with a button, or a clear spoken yes. One approval dials once.
- Calls go only to numbers from a place result or typed by the user. Any other number the model writes is removed from the answer.
- The AI caller says it is an AI and shares only the details shown on the approval card.
- A new phone number must key in an on-screen code before the AI speaks. Caller ID alone never unlocks history; a PIN does.
- Audio is not recorded. Transcripts are deleted after `TRANSCRIPT_RETENTION_DAYS`.

## Tests

`npm test` runs every scenario in the brief against local stand-ins for Sarvam, Twilio, Exotel and OpenStreetMap that follow their documented protocols. No keys or charges. `npm run doctor` checks the real services.

## Demo path

1. "Mujhe Noida Sector 62 ke paas hospital batao": Hinglish in, real hospitals out.
2. Tap **Talk** and carry on by voice. Interrupt it mid-sentence.
3. "I need a house near Sector 62 and a school for my child": two agents work on one request.
4. On a result, tap **Call for me**, check what will be shared, approve, and read the summary afterwards.
5. Set a phone PIN, dial the number, key in the PIN, and continue the same conversation.
6. "I need an ambulance, someone is unconscious": dial buttons appear before the AI replies.

## Known limits

- Property results are pages on listing sites found by search. India has no open listings API, so price and availability need confirming.
- OpenStreetMap lists few phone numbers in India. Use Google Places for a demo.
- Travel times ignore live traffic. There is no live train, flight or hotel availability.
- Reminders show while the web app is open, or through the calendar file. They do not ring a phone.
- Document help works on pasted text; file upload is not built.
- The interface labels are in English. Answers, voice and calls are multilingual.
- Run one server process. Live updates and caches are held in memory; add Redis before scaling out.
- The public OpenStreetMap, Nominatim and OSRM servers are for light use only.
