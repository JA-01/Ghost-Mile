# Ghost Mile: plan

A voice-based social network for places. People leave short voice messages ("ghosts") on a stretch of road. Whoever passes later hears them, can answer them, and can ask **the Keeper**, an AI archivist, about everything that was left there.

| Doc | What it is |
|---|---|
| `docs/PLAN.md` (this) | Product, what changed from the pitch, MVP / extensions / extras, demo script, architecture, risks |
| `docs/CONTRACT.md` | What both agents build against: repo layout, file ownership, shared types, HTTP API, Keeper contract, scripts, env |
| `docs/MVP-A-ARCHIVE.md` | Agent A brief: server, JSON-file store, seed pipeline, dashboard |
| `docs/MVP-B-DRIVE.md` | Agent B brief: traveler app (map, simulated drive, listening, leaving), the Keeper agent |
| `docs/SEED.md` | The demo road, its 6 places and 17 seeded ghosts (scripts, voices, effects) |
| `DESIGN.md` | Locked visual system (tokens, type, marks). Hallmark reads it first. |

Stack: React 19 + Vite + TypeScript, MapLibre, Node 24 + Express, one JSON file and a folder of mp3s on the laptop. No cloud, no accounts.

---

## 1. What changed from the pitch, and why

| # | Pitch | Change | Why |
|---|---|---|---|
| 1 | Hear, talk to the AI, and record while driving | Driving is listen-only and hands-free. The Keeper and recording unlock only when the car is parked. | Talking to an app and recording at 65 mph is distracted driving. Judges will ask. |
| 2 | Messages attached to a point | Attached to a **place**: a zone (600 to 1500 m radius) at a road mile. A clip that starts inside a zone finishes after you leave it. | At 65 mph you cross a point in under a second; a 40 s clip needs about 1.2 km of road. |
| 3 | The map shows every location and its recordings | The map shows *that* ghosts exist (count, sealed or not). Content opens only in range. The dashboard shows the archive's shape and one daily sentence, never the audio. | Otherwise it is a feed, and the core idea (you only hear it where it was left) is gone. |
| 4 | Four lifetime tiers: ephemeral, echo, memory, time capsule | Two independent fields: **lifetime** (a day, a month, stays) and an optional **seal date**. A sealed ghost's lifetime starts when it opens. | A time capsule is a start, not a lifetime. "For whoever passes on 24 December" = sealed until 24 Dec + lifetime a day. |
| 5 | AI called "The Ghost", messages also called ghosts | The AI is **the Keeper**. | "Ghost, play the ghost from 2019" is ambiguous by voice. The archivist role from the pitch stays. |
| 6 | Anonymous, but raw voice + exact GPS | Raw coordinates are never stored; a ghost belongs to a place (the nearest named place, or the nearest whole road mile). Voice disguise is extension E1. | A confession + exact location + real voice identifies people. |
| 7 | Synthetic narration "connects" messages; translation | No contributor's voice is ever synthesized. Narration and translation are the Keeper speaking in its own voice; originals always play untouched. | Putting words in a real person's mouth breaks the archive's trust. |
| 8 | Replies to replies | Flat threads: a reply joins its root's thread in time order and records which voice it answers. | It plays as one conversation across years; no tree to navigate by voice. |
| 9 | No algorithmic feed, unbounded messages per place | Fixed, legible arrival order: the largest living conversation first (max 4 voices), then max 2 unheard ghosts, newest first. The Keeper surfaces the rest on request. | Something has to decide what plays first. Make it predictable, not engagement-tuned. |
| 10 | Dashboard reference: login, profiles, names, avatars, "full story" | No accounts, names, avatars or profiles. The dashboard's daily fragment is one sentence and sends you to the road to hear the rest. | Anonymity and place-first. |
| 11 | Fictional recordings preloaded | Seeded ghosts carry `seeded: true`; the dashboard footer says the demo road's voices were written for the demo. | Fictional testimony presented as real is the first thing a judge distrusts. |
| 12 | (implicit) moderation | Out of scope for the hackathon by decision. Listed under extras as a launch requirement. | — |

Kept as pitched: anonymous voice messages on places, answering strangers, lifetimes, time capsules, the archivist AI that never impersonates, translation, story discovery, the journey-as-documentary idea, voices outliving their authors.

## 2. Text-first development (no ElevenLabs spend until voice is switched on)

One switch, `VITE_VOICE` in the root `.env`, decides how the app talks.

| | `VITE_VOICE=false` (default now) | `VITE_VOICE=true` (final) |
|---|---|---|
| Keeper | Text-only agent session: you type, its replies appear as text. Agent `conversation.text_only = true`, client `textOnly: true`, websocket via signed URL. | Same agent with speech: River voice, `eleven_v4_turbo`, WebRTC via conversation token. |
| Leaving a ghost | You type it (max 600 chars). Stored with no audio. | Mic recording (max 60 s) → ffmpeg → Scribe v3 transcript. |
| Seeded ghosts | Transcript shown for the clip's reading time until `npm run seed:audio` has run. | Real mp3s (TTS v4 + audio effects), generated once and committed. |

Credit spend happens only through two explicit actions: `npm run seed:audio` (once) and sessions with `VITE_VOICE=true`. Flipping the switch is: set `VITE_VOICE=true`, `npm run keeper:push`, restart `npm run dev`.

Account checked 2026-11-30: **free tier, 10,000 credits, 0 used**.

| Spend | Estimate | Note |
|---|---|---|
| Seed audio, 17 clips, `eleven_v4` | about 3,150 characters (sum of SEED.md texts) | Billing rate per character for v4: verify on the usage page after the first clip |
| Arrival sound, 1 SFX | small, one call | — |
| Scribe, per voice-mode recording | small, per minute of audio | — |
| Keeper, text mode | no audio pricing ("avoids audio pricing"); LLM usage may still bill | verify after the first session |
| Keeper, voice mode | per minute; the largest unknown | rehearse the voice demo only after upgrading or getting hackathon credits |

## 3. MVP

### 3.1 The demo it must run (this is the acceptance test)

Run from a fresh `npm run reset`, twice in a row, first with `VITE_VOICE=false`, later once with `VITE_VOICE=true`.

1. Open `/`. Night map of Route 66, Seligman to Kingman (about 86 miles). Six places with ghost counts; car at mile 0; nothing readable yet.
2. Press Drive (simulated, 60x). The car rolls into **Seligman**: arrival sound, the Listen panel opens, the first voices play. One is in Japanese.
3. Car is parked, so **Ask the Keeper** is enabled. "What did the Japanese one say?" The Keeper paraphrases it in English, as its own words, and says the original is hers.
4. Click **Peach Springs** on the map, then Drive here: the car jumps just short of it and rolls in. The arrival queue plays the "leaving home" conversation: 2024, then 2025, then 2026, with the gaps shown ("6 months later").
5. Ask the Keeper: "Did anyone ever answer her?" It answers in a sentence and calls `play_ghost` on the 2026 voice instead of retelling it. "What's the strangest thing anyone left on this road?" It describes the 2 a.m. trucker at Grand Canyon Caverns and says you have to drive there to hear it.
6. **Answer** the newest voice: type it (text mode) or record 20 s (voice mode), lifetime "A month", send. "This is what the road heard" shows the transcript; the new ghost appears at the end of the thread.
7. Demo panel, **New traveler**, then drive in again: the conversation now plays 4 voices, ending with the judge's.
8. Demo panel, clock **+1 day**: tonight's ephemeral ghost at Peach Springs has faded. Clock to the capsule date: the sealed ghost at Hackberry opens; drive there to hear it.
9. Open `/archive`: the Atlas shows the road; **What the Keeper heard** shows the judge's ghost as the newest mark on *The road in time*. Ask the Keeper about the whole road.

### 3.2 Part A: the Archive (Agent A, `docs/MVP-A-ARCHIVE.md`)

Server, data and dashboard. Everything that stores, serves or summarizes ghosts.

| ID | Deliverable |
|---|---|
| A0 | Workspace + `shared/` package (types, lifetime and visibility rules, route geometry). First commit; Agent B builds on it. |
| A1 | The road: Route 66 geometry from OSRM (committed), the 6 places snapped to it with miles. |
| A2 | JSON-file store + read API (`/api/route`, `/api/places`, `/api/places/:id`), demo clock header, `seed:db` (no credits), `reset`. |
| A3 | Write API: `POST /api/ghosts` for typed ghosts and, in voice mode, recordings (ffmpeg → Scribe v3); place snapping; validation. |
| A4 | `POST /api/keeper/session` (signed URL or conversation token) and `GET /api/stats`. |
| A5 | Dashboard: **Atlas** (`/archive`) and **What the Keeper heard** (`/archive/heard`) with *The road in time*. |
| A6 | `seed:audio`: 17 mp3s (TTS v4 + audio effects) and the arrival sound. Run once, only on the user's go-ahead. |

### 3.3 Part B: the Drive (Agent B, `docs/MVP-B-DRIVE.md`)

The traveler's app and the Keeper. Everything the person on the road sees, hears and says.

| ID | Deliverable |
|---|---|
| B0 | Web scaffold: Vite + React, tokens from `DESIGN.md`, router, API client, demo clock, `RouteMap`, `AppHeader`. |
| B1 | Drive: map, simulated car along the route, proximity and arrival, Drive here, demo panel. |
| B2 | Listen: arrival queue player, threads with time gaps, sealed and faded rows, heard tracking, parked-only actions. |
| B3 | The Keeper: agent config as code + push script, prompt, client tools (`play_ghost`, `open_recorder`, `show_place`), `KeeperPanel` in text mode with the voice-mode path. |
| B4 | Leave: type (text mode) or record (voice mode), lifetime, seal, themes, send, every error state. |
| B5 | Join: Keeper on the dashboard in road scope; full demo pass. |

## 4. Extensions (after the MVP, in this order)

| # | Extension | ElevenLabs | Notes |
|---|---|---|---|
| E1 | **Veil**: optional voice disguise when leaving a ghost; the original recording is never stored. | Voice Changer, `eleven_multilingual_sts_v2`, premade target voice | 1,000 credits per minute of audio |
| E2 | **Recently passed**: places you drove through in the last 24 h, answerable once parked. Fixes "I can't reply while driving". | — | localStorage list |
| E3 | **Real GPS + phone demo**: `watchPosition` as a second position source; HTTPS dev server (`@vitejs/plugin-basic-ssl`) so the phone's mic works over LAN. | — | Sim stays the default |
| E4 | **Your Mile**: after a drive, a 2 to 3 minute audio documentary: Keeper narration between the real clips over a music bed, stitched with ffmpeg. | TTS (Keeper voice), Music | The pitch's "ambient storytelling" |
| E5 | **Translation everywhere**: non-English ghosts get a translated transcript and "hear it in the Keeper's voice"; original kept. | TTS | Needs a text translation call: a text-only Keeper session |
| E6 | **Keeper's notes**: five written observations across the whole archive on the dashboard, produced by a text-only Keeper session and cached per archive version. | Agents (text) | Replaces the reference's "5 insights" without another LLM key |
| E7 | **Road ambience**: looping wind and tire bed under playback, ducked under voices. | Sound effects (`loop: true`) | — |
| E8 | **Time scrubber** on the Atlas: drag through the years and watch the road fill up. | — | Reuses the stats timeline |
| E9 | **Answer receipts**, opt-in: a device token; next visit, the Keeper tells you someone answered your ghost. No account. | — | Default stays "you may never know" |
| E10 | **A second road**: a city walking route (60 to 120 m radii) to show the model beyond highways. | TTS for its seeds | — |

## 5. Extra features (beyond the hackathon)

- Moderation and safety: transcript classification, report-to-hide, per-device rate limits, no-pin zones (homes, schools), takedown on request. A launch requirement, not a demo feature.
- Consent-based translation in the contributor's own voice (Dubbing API; needs a plan with voice cloning).
- CarPlay and Android Auto; offline prefetch of the ghosts along a planned route.
- A Ghost Mile hotline: a phone number on a sign at a rest stop; call it to hear that place and talk to the Keeper (Agents telephony).
- Many roads, user-named places, local stewards (libraries, historical societies).
- Keeper memory per device ("last time you were here, the capsule was still sealed").
- Opt-in open licensing per ghost for oral-history archives.

## 6. Architecture

```mermaid
flowchart LR
  subgraph Browser["React app (Vite, :5173)"]
    Drive["Drive / Listen / Leave"]
    Dash["Dashboard: Atlas, What the Keeper heard"]
    Keeper["KeeperPanel"]
  end
  subgraph Laptop["Node server (:8787)"]
    API["Express API"]
    DB[("server/data/db.json")]
    Audio[("server/data/audio/*.mp3")]
  end
  EL["ElevenLabs"]
  Seed["seed scripts"]
  Drive -->|"/api, /audio"| API
  Dash -->|"/api/stats"| API
  Keeper -->|"POST /api/keeper/session"| API
  API --> DB
  API --> Audio
  API -->|"signed URL or WebRTC token"| EL
  Keeper <-->|"text websocket or voice WebRTC"| EL
  API -->|"Scribe v3, voice mode only"| EL
  Seed -->|"TTS v4 + SFX, once"| EL
```

The API key never reaches the browser: the server mints Keeper sessions and calls Scribe. The agent has authentication enabled, so its id alone can't start sessions.

## 7. Risks

| Risk | Mitigation |
|---|---|
| Free-tier credits run out mid-rehearsal | Text mode by default; seed audio generated once and committed; upgrade or use hackathon credits before voice rehearsals. |
| The Keeper hears a clip it plays (voice mode) | Mic muted for the length of `play_ghost`; clip starts only after the Keeper stops speaking. |
| Venue Wi-Fi | Map tiles and the agent need network; fonts are bundled (`@fontsource`). Bring a phone hotspot. |
| OSRM demo server rate limits | Route fetched once and committed as `server/seed/route.json`. |
| CARTO basemap terms | Free for low-volume, non-commercial use with attribution; keep the attribution visible. |
| Demo date drifts from seed dates | Recent seed ghosts use relative times (`-17h`, `-28d`) resolved at `seed:db`/`reset`, so "tonight" and "fading soon" are always true on demo day. |
