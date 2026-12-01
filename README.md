# Ghost Mile

**A voice-based social network for places.** Leave a voice on a stretch of road; whoever passes later hears it, can answer it, and can ask an AI archivist about everything left there.

Ghost Mile is a working demo built for the ElevenLabs hackathon. It simulates an 89-mile drive along Route 66 from Seligman to Kingman, Arizona, where 17 seeded voices wait at six places. You hear a voice only when you stop where it was left.

![The Drive screen: night map of Route 66, the car at Seligman, and the Keeper in the side rail](docs/images/drive.webp)

## What it does

| | |
|---|---|
| **Drive** | The car rolls along the real Route 66 geometry at 60×. The map shows that voices exist, never what they say. Approaching a place, the Keeper tells you what is ahead; on arrival, its voices play. |
| **Listen** | A place's threads play as conversations across years, with the gaps in words ("6 months later"). Sealed voices show a date; faded voices leave a tombstone. |
| **Leave** | Parked at a place, record up to 60 seconds (voice mode) or type up to 600 characters (text mode). Choose a lifetime, optionally seal it until a date, pick up to two themes, then answer a voice or start a new thread. |
| **The Keeper** | An ElevenLabs agent that rides along, knows the current archive, plays voices on request, and opens the recorder when you want to answer someone. It never invents a voice, a date, or a detail the archive does not hold. |
| **The Archive** | Two dashboard pages: the **Atlas**, a road map with per-place counts, themes, and a daily fragment; and **What the Keeper heard**, a timeline of every voice across the years. Neither page exposes audio content. |

| Atlas | What the Keeper heard |
|---|---|
| ![The Atlas: the whole road, place counts, and the day's fragment](docs/images/atlas.webp) | ![The road in time: every voice plotted by place and year](docs/images/heard.webp) |

| A place | Leaving a voice |
|---|---|
| ![Peach Springs selected, with open counts and themes in the rail](docs/images/place.webp) | ![The Leave form: record control, lifetimes, seal option, and themes](docs/images/leave.webp) |

## How it works

```mermaid
flowchart LR
  subgraph Browser["React app — Vite, :5173"]
    Drive["Drive · Listen · Leave"]
    Archive["Atlas · What the Keeper heard"]
    Keeper["Keeper session<br/>client tools"]
  end

  subgraph Server["Express API — Node 24, :8787"]
    API["/api/*"]
    Store[("JSON file or<br/>PostgreSQL")]
    Audio[("mp3 storage")]
  end

  EL["ElevenLabs<br/>Agents · Scribe · TTS · SFX"]
  Seed["Seed pipeline"]

  Drive -->|"REST + multipart"| API
  Archive -->|"stats, places"| API
  Keeper -->|"session token"| API
  API --> Store
  API --> Audio
  API -->|"signed URL / WebRTC token"| EL
  Keeper <-->|"text WebSocket / voice WebRTC"| EL
  API -->|"Scribe transcript"| EL
  Seed -->|"voices + audio effects, once"| EL
```

The API key never reaches the browser. The server mints Keeper sessions and calls Scribe; the browser only ever holds a short-lived signed URL or conversation token. The Keeper agent has authentication enabled, so its agent id alone cannot start a session.

### Lifetimes and sealing

Two independent fields decide when a voice exists and who can hear it:

- **Lifetime**: `ephemeral` (a day), `echo` (a month), or `memory` (stays).
- **Seal**: optional date until which the content is withheld.

A sealed voice's lifetime starts when it unseals, so "for whoever passes on 24 December, for a day" is a seal plus an ephemeral lifetime. A voice is `open`, `sealed`, or `faded` at any requested instant; the demo clock can move forward without rewriting records.

### The demo road

| Place | Mile | Voices |
|---|---:|---:|
| Seligman | 0.0 | 3 |
| Grand Canyon Caverns | 25.4 | 3 |
| Peach Springs | 37.6 | 4 |
| Mile 50 | 50.0 | 3 |
| Hackberry | 61.3 | 2 open, 1 sealed |
| Kingman | 89.1 | 1 |

The seed is built to show a conversation across three years, a story split between two ends of the road, an ephemeral voice that fades, a time capsule that opens, and an answer to a stranger. See [docs/SEED.md](docs/SEED.md).

## ElevenLabs used

- **Agents** for the Keeper. Its prompt and config live as code in [`agent/`](agent/); `npm run keeper:push` creates or updates the agent. Per-turn dynamic variables (archive, place, scope, demo date) keep it grounded, and three client tools connect it to the screen: `play_ghost`, `open_recorder`, `show_place`.
- **TTS v4 + audio effects** for the 17 seeded recordings, committed under `server/seed/audio/` so the demo needs no generation at run time.
- **Scribe** for transcripts when a traveler records a voice.
- **Sound effects** for the arrival chime at `web/public/sfx/arrival.mp3`.

Text mode is the default: the Keeper replies in text, and ghosts are typed. Voice mode is one switch, `VITE_VOICE=true`, plus a Keeper push.

## Run it locally

Prerequisites: Node 24+, an ElevenLabs API key.

```bash
npm install
cp .env.example .env      # add ELEVENLABS_API_KEY
npm run keeper:push       # creates the Keeper and writes KEEPER_AGENT_ID to .env
npm run seed              # builds server/data/db.json from the seed
npm run dev               # server :8787, web :5173
```

Open <http://localhost:5173>. The drive works without an ElevenLabs key; the Keeper and voice submissions need one.

For the spoken Keeper and recorded ghosts:

```bash
# .env: VITE_VOICE=true
npm run keeper:push       # repush so the agent opens in voice mode
npm run dev
```

Demo controls are available only with `DEMO_MODE=1`: move the archive clock forward and reset the shared archive. Do not enable them on a public deployment.

### Environment

| Variable | Used by | Purpose |
|---|---|---|
| `ELEVENLABS_API_KEY` | server, agent | Keeper sessions and Scribe. Server-side only. |
| `KEEPER_AGENT_ID` | server | The agent id; written by the first `keeper:push`. |
| `VITE_VOICE` | web, server, agent | `true` enables the microphone, spoken Keeper, and audio submissions. |
| `PORT` | server | Default `8787`. |
| `DEMO_MODE` | server | `1` honors the demo clock and the reset endpoint. |
| `DATABASE_URL` | server | Optional. PostgreSQL for hosted deployments; without it the server uses `server/data/`. |

### Scripts

| Script | Does |
|---|---|
| `npm run dev` | Runs the API and the Vite app together. |
| `npm run seed` | Rebuilds the local archive from `server/seed/`. |
| `npm run reset` | Reseeds and deletes submitted recordings. |
| `npm run seed:audio` | Regenerates missing seed audio via TTS and SFX. Costs credits; not needed for a normal run. |
| `npm run keeper:push` | Creates or updates the Keeper from `agent/`. |
| `npm test` | Vitest across workspaces. |
| `npm run typecheck` | TypeScript across workspaces. |

## Project layout

```
shared/   types, lifetime/visibility rules, route geometry   @ghostmile/shared
server/   Express API, seed, storage (JSON or PostgreSQL)    @ghostmile/server
web/      React app: drive, listen, leave, keeper, archive   @ghostmile/web
agent/    Keeper prompt and agent config as code             @ghostmile/agent
docs/     contract, plan, seed, MVP briefs
```

`shared/` is consumed as TypeScript source by the other workspaces, so there is no build step. The server uses a single JSON document with an optional PostgreSQL backend; recordings are files locally and `bytea` when hosted.

## Deploy on Vercel

Import the repository root as one project. [`vercel.json`](vercel.json) configures two services: Express for `/api/*` and `/audio/*`, Vite for everything else. Browser requests stay relative.

Set these project environment variables:

- `DATABASE_URL`: a PostgreSQL connection string (use a separate database for previews). Tables are created and seeded on first use.
- `ELEVENLABS_API_KEY`, `KEEPER_AGENT_ID`: server-side credentials.
- `VITE_VOICE=true` if the deployed Keeper should speak; configure the agent with `npm run keeper:push`. Vite reads it at build time, the server at run time.
- Leave `DEMO_MODE` unset in public deployments. With `1`, visitors can shift the clock and reset the shared archive, which can spend credits.

For local Vercel routing, run `npx vercel@latest dev --local` after `npm install`.

## Notes

- Every seeded voice is fiction and marked `seeded: true`; the dashboard says so. Voices visitors leave are real.
- Place radii are 700–1500 m, because at 65 mph a point is crossed in under a second. A recording that starts inside a zone finishes after leaving it.
- Coordinates are never stored: a voice belongs to the nearest named place, or to a whole road mile.
- No accounts, names, avatars, likes, or algorithmic feed. Arrival order is fixed and predictable.

Planning and contracts: [plan](docs/PLAN.md) · [contract](docs/CONTRACT.md) · [the demo road](docs/SEED.md) · [design system](DESIGN.md) · [MVP A: archive](docs/MVP-A-ARCHIVE.md) · [MVP B: drive](docs/MVP-B-DRIVE.md)
