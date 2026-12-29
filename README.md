<h1><img src="web/public/icon.svg" width="34" alt=""> Yapper</h1>

**AI agents that find things out and make the phone calls for you, in your own language.**

Ask for a plumber, a clinic or a caterer. Yapper finds real places, shows where each phone number came from and, once you say yes, calls them and tells you what they said. You can also make an agent of your own from one sentence.

Built on [Sarvam AI](https://www.sarvam.ai) for the Sarvam AI Hackathon 2026, Open Initiative Track.

![Yapper's home screen, with a box to ask anything and a list of ready-made agents](docs/images/home.png)

**Contents:** [Features](#features) · [Quick start](#quick-start) · [Settings](#settings) · [Phone calls and WhatsApp](#phone-calls-and-whatsapp) · [Deploy](#deploy) · [How it works](#how-it-works) · [Add to it](#add-to-it) · [Safety and privacy](#safety-and-privacy) · [Development](#development) · [Project status](#project-status)

## Features

### Ask for anything

Type or talk. Yapper picks the right agent, or uses two together when a request needs both. It can find any kind of place or local service, look things up, convert currency, do sums, check weather and routes, and set reminders.

![Two grocery stores with address, distance, hours, phone number and a button to call](docs/images/places.png)

| Agent | Ask it |
|---|---|
| Healthcare & Emergency | "Find a hospital near me" |
| Real Estate | "2BHK in Noida Sector 62 under ₹20,000" |
| Tutor & Education | "Photosynthesis Hindi mein samjhao" |
| Legal Information | "My landlord won't return my deposit" |
| Finance & Money | "EMI on ₹30 lakh at 8.5% for 20 years" |
| Career & Jobs | "React internships in Bengaluru" |
| Travel & Discovery | "3 days in Jaipur under ₹10,000" |
| Government Services | "How do I update my Aadhaar address?" |
| Agriculture & Farmers | "Gehu mein pehli sinchai kab karein?" |
| Automobile & Roadside | "My car won't start" |
| General Assistant | "Grocery stores open near me", "A wedding photographer in Pune", "What is $250 in rupees?" |

These subjects are strengths, not limits. Every ready-made agent can use the shared tools.

### Find and call

Say what you need, like "a caterer in Indiranagar for 40 people" or "a plumber in Sector 62 who can come today". You can also paste names and numbers you already have.

1. **Find.** Yapper looks for real places and their phone numbers.
2. **Check.** You choose who to call, the language, the questions and what may be shared. Nobody has been called yet.
3. **Call.** Your AI caller phones them one at a time. You read along live and can stop at any point.
4. **Compare.** You get a ranked report of what each one said, what's still unanswered and what to do next.

| Reading along live | The report |
|---|---|
| ![A live transcript of the AI caller talking to a store](docs/images/calling.png) | ![A ranked report comparing two stores](docs/images/report.png) |

<sub>Screenshots are from demo mode. The places, numbers and answers are made up.</sub>

### Make your own agent

Say who you need: "My dadi, teaching me her recipes in Hinglish." The agent is made straight away and its chat opens.

- **It has its own face, voice and personality.** Press **Edit** to change them, or just say "funnier, and more Hinglish".
- **It remembers you.** You can see everything it knows and make it forget any of it.
- **It can message you first.** Choose a time and it checks in. If your number is verified, it can ring you too.
- **Agents work together.** Type `@name` to bring one into a chat, or `@everyone` to hear three answer.
- **You can share it.** Others can meet your agent or make their own version. Your chats, its memory of you and your nickname stay private, but its instructions can be copied.

### Languages

English, Hindi, Hinglish, Tamil, Telugu, Bengali, Marathi, Kannada, Malayalam, Gujarati and Punjabi, in text and voice. Menus and buttons are in English.

### Emergencies

Describe an emergency and the 112 and 108 buttons appear at once, with first steps and nearby hospitals. This uses fixed rules, not the AI model, so it works even when the model is down. The buttons open your own phone's dialler. **Yapper can't send an ambulance, and never says one is coming.**

## Quick start

### Try the demo, no keys needed

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/ananyapandey9895/sarv.git
cd sarv
npm install
npm run demo
```

Open http://localhost:8788. This is the real app with scripted answers, invented places and a pretend phone line. It never places a real call, and it forgets everything when it stops. Things to try:

- "Grocery stores near me", "Find a hospital near me" or "EMI on ₹30 lakh at 8.5% for 20 years"
- **Make an agent**, then tell it "I love filter coffee" and ask what it knows about you
- **Find and call**, with "Need a grocery store in Sector 62, Noida that delivers". Create an account with any email first, because guests can't make calls.

### Run it for real

Get a [Sarvam API key](https://indus.sarvam.ai), then:

```sh
cp .env.example .env     # put your key after SARVAM_API_KEY=
npm run doctor           # checks each service you've set up; uses a little credit
npm run build
npm start
```

Open http://localhost:8787. There's no database to set up: one is created in `./data`.

## Settings

Only the Sarvam key is required. When another source is missing, Yapper says so instead of guessing, and the Settings page shows what's connected.

| Service | Adds | Settings in `.env` |
|---|---|---|
| **Sarvam AI** | Chat, voice and translation. **Required** | `SARVAM_API_KEY` |
| **Google Places** | Ratings, opening hours and many more phone numbers. **Recommended** | `GOOGLE_PLACES_API_KEY` |
| **Tavily** | Web search, reading pages, property and government sites. **Recommended** | `TAVILY_API_KEY` |
| Twilio or Exotel | Phone calls, and WhatsApp through Twilio | [See below](#phone-calls-and-whatsapp) |
| Adzuna | Job listings | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` |
| data.gov.in | Mandi prices | `DATA_GOV_IN_API_KEY` |
| Resend | Password reset emails | `RESEND_API_KEY`, `EMAIL_FROM` |

These work without a key: OpenStreetMap (places), Open-Meteo (weather), OSRM (routes), Wikipedia (facts) and Frankfurter (exchange rates). The free map servers are shared and sometimes busy, so use Google Places for anything important.

<details>
<summary><b>Server settings and limits</b></summary>

| Setting | Default | What it does |
|---|---|---|
| `PORT` | `8787` | Port to listen on |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` in a container. The Dockerfile already does |
| `PUBLIC_URL` | empty | Public https address, with no slash at the end. Needed for calls and secure cookies |
| `APP_URL` | `PUBLIC_URL` | Address used in emails, if it's different |
| `DATABASE_URL` | empty | Postgres address. Empty uses the built-in database |
| `TRANSCRIPT_RETENTION_DAYS` | `30` | Days without activity before chats and transcripts are deleted |
| `MAX_TURNS_PER_MINUTE` | `20` | Messages one person can send each minute |
| `MAX_CALLS_PER_DAY` | `10` | Calls each account can make |
| `MAX_CALL_SECONDS` | `600` | Longest call |

</details>

## Phone calls and WhatsApp

Calls need a public https address in `PUBLIC_URL`. To test from your own computer, install `cloudflared` and run `cloudflared tunnel --url http://localhost:8787`. That address changes on every restart, so update `PUBLIC_URL` and the webhooks each time.

**Twilio**

1. Set `TELEPHONY_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_PHONE_NUMBER`.
2. In the Twilio console, set "A call comes in" on your number to `PUBLIC_URL/telephony/twilio/voice` (POST).
3. Allow calls to India under Voice geographic permissions.
4. For WhatsApp, set `TWILIO_WHATSAPP_NUMBER` and point incoming messages to `PUBLIC_URL/telephony/twilio/whatsapp`.

Twilio can call India only from a [non-Indian number](https://www.twilio.com/en-us/guidelines/in/voice), and the person called must have agreed to be contacted. A trial account can call only numbers you've verified with Twilio.

**Exotel**

1. Set `TELEPHONY_PROVIDER=exotel` and the `EXOTEL_` values.
2. Ask Exotel to enable the Voicebot applet, and point it at `wss://YOUR_HOST/telephony/exotel/stream/in-YOUR_EXOTEL_STREAM_SECRET`.

Restart the server after changing any of these.

| What it can do | Twilio | Exotel |
|---|---|---|
| You call in and talk to an agent | Yes | Yes |
| An agent calls you | Yes | Yes |
| AI calls a business for you and reports back | Yes | Yes |
| Record calls in Find and call | Yes | Not built |
| Ring you, then connect you to a business | Yes | Not built |
| Transfer a live call | Yes | Not built |
| Three-way call with the AI | Not built | Not built |

## Deploy

The included `Dockerfile` runs on any host that supports Docker and WebSockets. On [Render](https://render.com):

1. Create a **Postgres** database and copy its **Internal Database URL**.
2. Create a **Web Service** from this repo, with the language set to **Docker**, in the same region as the database.
3. Add `SARVAM_API_KEY`, `DATABASE_URL` and `PORT=10000`. Don't upload your whole `.env`: its `HOST=127.0.0.1` would make the app unreachable.
4. Set the health check path to `/healthz` and deploy.
5. Add the address you're given as `PUBLIC_URL`, then deploy again.

Good to know:

- **Run one copy, and keep it always on.** Reminders, check-ins and live calls run inside the server.
- **Keep the data somewhere permanent.** Use `DATABASE_URL`, or mount a volume at `/app/data`.
- **Anyone with the link can use your Sarvam credit**, even without an account. Lower `MAX_TURNS_PER_MINUTE` for a public link.

## How it works

Web, voice, phone and WhatsApp all go through the same steps, so a conversation can move between them.

```mermaid
flowchart LR
  A[Web chat] --> E
  B[Browser voice] --> V[Voice session]
  C[Phone call] --> V
  V --> E
  D[WhatsApp] --> E
  E[Emergency check] --> R[Router]
  R --> S[One or more agents]
  S <--> T[Live data tools]
  S --> G[Phone number guard]
  G --> H[(Saved conversation)]
```

| Sarvam job | Model |
|---|---|
| Chat, choosing agents, call summaries | `sarvam-105b` |
| Live voice replies | `sarvam-105b-conversations` |
| Speech to text | `saaras:v4` |
| Text to speech | `bulbul:v4-flash`, and `bulbul:v3` for Bengali and Kannada |
| Translation | `mayura:v1` |

The app is TypeScript throughout: Fastify on the server, React and Tailwind CSS in the browser, and Postgres for storage.

<details>
<summary><b>Where things are</b></summary>

| Path | Contents |
|---|---|
| `server/orchestrator` | The conversation engine, routing and safety rules |
| `server/agents` | Ready-made agents, and the ones people make |
| `server/tools` | The tool registry, and the main tools such as places, web search and reminders |
| `server/integrations` | Add-on tools, one file each |
| `server/investigate.ts` | Find and call: the brief, search, call queue and report |
| `server/sarvam` | Chat, speech and translation |
| `server/voice`, `server/telephony` | Live voice and phone calls |
| `server/routes` | The web API and phone webhooks |
| `shared` | Faces, skills and personalities, used by the server and the browser |
| `web/src` | The interface |
| `demo` | Demo mode and its made-up data |
| `tests` | Tests and stand-in services |

</details>

## Add to it

**A new tool** is one file in `server/integrations`. It loads by itself. For example, `parcel.ts`:

```ts
import { z } from 'zod'
import { registerTool } from '../tools/registry.ts'

registerTool({
  name: 'track_parcel', label: 'Tracking your parcel',
  description: 'Say when to use it. The AI reads this to decide.',
  schema: z.object({ number: z.string() }),
  common: true,            // every ready-made agent can use it
  skill: 'web',            // so can agents people make with this skill
  source: { name: 'Parcel tracking', for: 'Courier status', missing: () => process.env.PARCEL_KEY ? [] : ['PARCEL_KEY'] },
  run: async a => ({ data: await track(a.number), cards: [], contacts: [] }),
})
```

Here `track` stands for your own function. `data` goes to the AI, `cards` appear on screen, and numbers in `contacts` can be called once the user approves. If a key is missing, the AI is told to use something else and Settings shows the service as off.

**A new ready-made agent** is one `registerAgent({ ... })` call in `server/agents/definitions.ts`. The router and the interface pick it up.

## Safety and privacy

- **No made-up phone numbers.** A number that didn't come from a source, a file or you is removed from the answer.
- **No call without your yes.** The AI can only prepare a call. You see who, why and what will be shared, and one approval dials once.
- **It says it's an AI.** It's also told to share only the details you approved.
- **Caller ID isn't enough.** Opening your history by phone needs your PIN.
- **Recording is off by default.** You can turn it on for a search in Find and call (Twilio only), and the caller says so at the start. Recordings stay in your Twilio account until you delete the search or your data. The 30-day clean-up doesn't remove them.
- **Your data is yours to delete.** Chats and transcripts go after 30 days without activity, or at once from Settings.
- **Keys stay on the server.** `.env` is ignored by git.

Health, legal and money answers are general information, not professional advice.

## Development

```sh
npm run dev         # server, restarts when you edit
npm run dev:web     # interface with live reload, on port 5173
npm test            # all tests; no keys needed and nothing is charged
npm run typecheck
```

Run `dev` and `dev:web` together in two terminals.

## Project status

This is a hackathon prototype.

| Part | Tested with |
|---|---|
| Chat, tools, speech and translation | The live Sarvam service |
| Free place search, weather, facts and exchange rates | The live services |
| Phone calls, call recording and WhatsApp | Stand-ins only. **No real call has been made yet** |
| Google Places, Tavily, Adzuna and data.gov.in | Not yet, as they need keys |

Known limits:

- It can't book, order or pay for anything.
- OpenStreetMap lists few phone numbers for India and has no ratings.
- Property results are pages from listing sites, so confirm the price and availability.
- There's no live traffic, or train, flight and hotel availability.
- Reminders appear while the web app is open, or through a calendar file.
- Files can be PDF, Word (.docx) or text, up to 5 MB. Agents read about the first 30,000 characters, and can't read photos or scanned pages.

## Data credits

Places and maps © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Weather by [Open-Meteo](https://open-meteo.com). Routes by [OSRM](https://project-osrm.org). Facts from [Wikipedia](https://www.wikipedia.org). Exchange rates by [Frankfurter](https://frankfurter.dev).
