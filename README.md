<h1><img src="web/public/icon.svg" width="34" alt=""> Yapper <sub></sub></h1>

**Make an AI agent of your own.** Say who you need in one sentence, typed or spoken, in your own language. Yapper gives them a name, a face, a voice and a memory of you. The name means "your own" in Hindi.

Built on [Sarvam AI](https://www.sarvam.ai) for the Sarvam AI Hackathon 2026, Open Initiative Track.

## Make an agent in a minute

1. **Say who you need.** "My dadi, teaching me her recipes in Hinglish."
2. **Talk to it.** Your agent is made straight away and its chat opens. Type, speak in the browser or have it ring your phone.
3. **Make it yours.** Press **Edit** and say what to change ("funnier, and more Hinglish"), or set the face, personality, voice, skills and what it calls you.

## What makes it personal

- **A face of its own.** Faces are drawn from more than 50,000 combinations. They blink, look at your cursor and move their mouth while they talk.
- **It remembers you.** Tell it you're vegetarian once. You can see everything it knows and make it forget any of it. Memory is private to you and that agent.
- **It messages you first.** Choose a time and it checks in, using what it remembers. If your number is verified, it can ring you too.
- **Your agents work together.** Type `@name` to bring one into a chat, or `@everyone` to hear three answer the same question.
- **Share it.** Send a link so anyone can meet your agent or make their own version. Your chats, its memory of you and your nickname are never shared. Its instructions can be copied.

## Find and call

Open **Find and call** and say what you need, like "a caterer in Indiranagar for 40 people", "a plumber in Sector 62 who can come today" or "a 2-sharing PG in Koramangala under ₹15,000". It works for any kind of place or service. You can also paste names and numbers you already have.

1. **Find.** Yapper reads the brief, then looks for real places and their phone numbers. Every number shows its source.
2. **Check.** Choose who to call and in which language. Edit the questions and what may be shared. Nobody has been called yet.
3. **Call.** Your AI caller phones them one at a time. You read along live and can stop at any point.
4. **Compare.** You get a ranked report with what each one said, what's still unanswered and what to do next.

You can also dial any number yourself, or press **Connect me** to have Twilio ring your verified phone and join you to them.

It needs `SARVAM_API_KEY` to read the brief. Numbers come from OpenStreetMap for free, and `GOOGLE_PLACES_API_KEY` finds many more. `TAVILY_API_KEY` adds listing pages. AI calls need Twilio or Exotel. Each account can make 10 calls a day unless you change `MAX_CALLS_PER_DAY`.

## What it won't do

- **It doesn't make up contacts.** Any phone number that didn't come from a real source, or from you, is removed from the answer.
- **It never calls a business without asking.** The approval card shows who will be called, why, and exactly which details will be shared.
- **It never pretends to be human.** These rules apply to every agent, whatever its instructions say.

It works in English, Hindi, Hinglish, Tamil, Telugu, Bengali, Marathi, Kannada, Malayalam, Gujarati and Punjabi.

## Ready-made agents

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

You don't have to choose one. Just ask, and Yapper picks the agent, or uses two together when a request needs both.

Every ready-made agent can also use the shared tools, so none of them is limited to its own subject. They can find **any** kind of place or local service, search the web, read a page, look up facts, convert currency, do sums, check weather and routes, set reminders, call a business, or call several and compare. Where a source lists them, results show the address, phone number, rating and hours, with buttons to call.

## In an emergency

Describe an emergency and the 112 and 108 buttons appear at once, with first steps and nearby hospitals. This part uses fixed rules, not the AI model, so it works even when the model is unavailable.

The buttons open your own phone's dialler, because internet calling services such as Twilio don't carry emergency calls in India. Yapper can't send an ambulance and never says that one is coming.

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer and a [Sarvam API key](https://indus.sarvam.ai).

```sh
git clone https://github.com/ananyapandey9895/sarv.git
cd sarv
npm install
cp .env.example .env
```

Put your key after `SARVAM_API_KEY=` in `.env`, then:

```sh
npm run doctor
npm run build
npm start
```

Open http://localhost:8787. `npm run doctor` makes one small real request to each service you've set up and tells you what's working. No database setup is needed.

### Try it without any keys

```sh
npm run demo
```

Open http://localhost:8788. This is the real app on made-up data: scripted answers, invented places and a pretend phone line. It ignores `.env`, never places a real call and forgets everything when it stops. Press **Try the demo** to ask something, or **Make one** to make an agent from one of the ideas. Tell your agent "I love filter coffee", then ask what it knows about you. For the ready-made agents, open **Find and call**, or try "Find a hospital near me", "My car won't start" or "EMI on ₹30 lakh at 8.5% for 20 years". Create an account with any email to try "Call for me".

### Optional services

Yapper runs without these. When a live source is missing, the agent says so instead of guessing.

| Service | Adds | Settings in `.env` |
|---|---|---|
| Google Places | Phone numbers, ratings and opening hours. **Recommended** | `GOOGLE_PLACES_API_KEY` |
| Tavily | Web search, reading pages, property and government sites. **Recommended** | `TAVILY_API_KEY` |
| Adzuna | Job listings | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` |
| data.gov.in | Mandi prices | `DATA_GOV_IN_API_KEY` |
| Resend | Password reset emails | `RESEND_API_KEY`, `EMAIL_FROM` |
| Twilio or Exotel | Phone calls, plus WhatsApp through Twilio | See below |

Maps, weather, routes, background facts and exchange rates work without a key, through OpenStreetMap, Open-Meteo, OSRM, Wikipedia and Frankfurter.

<details>
<summary><b>Set up phone calls and WhatsApp</b></summary>

1. Give your server a public https address. For a demo, install `cloudflared` and run `cloudflared tunnel --url http://localhost:8787`. Put the address in `PUBLIC_URL`.
2. **With Twilio,** set `TELEPHONY_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_PHONE_NUMBER`. Then, in the Twilio console:
   - On your number, set "A call comes in" to `PUBLIC_URL/telephony/twilio/voice` (POST).
   - Allow calls to India under Voice geographic permissions.
   - For WhatsApp, set `TWILIO_WHATSAPP_NUMBER` and point incoming messages to `PUBLIC_URL/telephony/twilio/whatsapp`.
3. **With Exotel,** set `TELEPHONY_PROVIDER=exotel` and the `EXOTEL_` values. Ask Exotel to enable the Voicebot applet and point it at `wss://YOUR_HOST/telephony/exotel/stream/in-YOUR_EXOTEL_STREAM_SECRET`.
4. Restart the server.

Good to know:

- Twilio can call India only from a [non-Indian number](https://www.twilio.com/en-us/guidelines/in/voice), and the person called must have agreed to be contacted.
- A Twilio trial account can call only numbers you've verified with Twilio.
- Tunnel addresses change on restart. Update `PUBLIC_URL` and the webhooks each time.

| What it can do | Twilio | Exotel |
|---|---|---|
| You call in and talk to an agent | Yes | Yes |
| An agent calls you | Yes | Yes |
| AI calls a business for you and reports back | Yes | Yes |
| Record calls in Find and call | Yes | Not built |
| Ring you, then connect you to a business | Yes | Not built |
| Transfer a live call | Yes | Not built |
| Three-way call with the AI | Not built | Not built |

</details>

## How it works

Every channel goes through the same steps, which is why a conversation can move between them.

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

### Sarvam AI models used

| Job | Model |
|---|---|
| Chat, choosing agents, call summaries | `sarvam-105b` |
| Live voice replies | `sarvam-105b-conversations` |
| Speech to text | `saaras:v4` |
| Text to speech | `bulbul:v4-flash`, and `bulbul:v3` for Bengali and Kannada |
| Translation | `mayura:v1` |

**Also used:** TypeScript, Fastify, React, Tailwind CSS and Postgres. An embedded database runs by default; set `DATABASE_URL` to use your own.

### Where things are

| Folder | Contents |
|---|---|
| `server/agents` | Each agent's instructions, tools and example questions |
| `server/orchestrator` | Routing, the main conversation engine and safety rules |
| `server/tools` | The tool registry, places, property, jobs, weather, reminders, call requests |
| `server/integrations` | Add-on capabilities, one file each: facts, currency, sums, page reading, comparing by phone |
| `server/sarvam` | Chat, speech and translation |
| `server/voice`, `server/telephony` | Live voice and phone calls |
| `server/investigate.ts` | Find and call: reading the brief, search, the call queue and the report |
| `server/agents/custom.ts` | Agents people make: creation, memory, sharing and check-ins |
| `shared` | The name, faces, skills and personalities, used by the server and the interface |
| `web/src` | The interface |
| `demo` | Demo mode and its made-up data |
| `tests` | Test scenarios and stand-in services |

**Adding a capability** takes one new file in `server/integrations`. It loads by itself:

```ts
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

`data` goes to the AI, `cards` go on screen, and any phone number in `contacts` can be called once the user approves. When a key is missing, the AI is told to use something else, and Settings shows the source as not set up.

**Adding a ready-made agent** takes one `registerAgent({ ... })` call in `server/agents/definitions.ts`. It then shows up in the router and the interface.

## Safety and privacy

- The AI can only *prepare* a call. It's placed after you press the button or clearly say yes, and one approval dials once.
- The AI caller says it's an AI and is told to share only the details you approved.
- Caller ID alone never opens your history. You need your PIN.
- Call audio is recorded only if you turn that on for a search in Find and call (Twilio only), and the caller says so at the start. Recordings stay in your Twilio account. Deleting the search or your data deletes them, but the 30-day clean-up doesn't. Chats and transcripts are deleted after 30 days without activity, and you can delete everything from Settings.
- API keys stay on the server.
- Health, legal and money answers are general information, not professional advice.

## Development

```sh
npm run demo        # the app on made-up data, on port 8788
npm run dev         # server, restarts when you edit
npm run dev:web     # interface with live reload, on port 5173
npm test            # all tests; no keys needed and nothing is charged
npm run typecheck
```

A `Dockerfile` is included for deployment. Mount a volume at `/app/data`, or set `DATABASE_URL`, so conversations survive a restart. Set `PUBLIC_URL` to the https address, and use `/healthz` as the health check. Run one copy only, and keep it always on: reminders, check-ins and live calls run inside the server.

## Project status

This is a hackathon prototype. The tests cover chat, voice, phone, WhatsApp and call approval using stand-ins that follow the documented Sarvam, Twilio and Exotel protocols. **Full conversations and calls on the live Sarvam, Twilio and Exotel services haven't been tested yet.**

Current limits:

- Property results are pages from listing sites, so confirm the price and availability.
- OpenStreetMap has few phone numbers for India. Google Places fills most of that gap.
- There's no live traffic, or train, flight and hotel availability.
- Reminders appear while the web app is open, or through a calendar file.
- You can add PDF, Word (.docx) and text files up to 5 MB. Agents read about the first 30,000 characters. Photos and scanned pages can't be read yet.
- Menus and buttons are in English. Answers and calls are multilingual.
- It runs as a single server process.

## Data credits

Places and maps © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Weather by [Open-Meteo](https://open-meteo.com). Routes by [OSRM](https://project-osrm.org).
