# Ghost Mile: the contract

Both agents build against this file. Agent A owns `shared/` and the HTTP API; B owns the Keeper contract (section 8). Announce changes to the other agent before they depend on them.

## 1. Repo layout and ownership

```
package.json            A  npm workspaces: shared, server, web, agent; root scripts
.env.example            A  every variable in section 3, no values
.gitignore              A  adds server/data/, web/dist/
DESIGN.md, docs/        -  planning; edit only by agreement
shared/                 A  @ghostmile/shared, consumed as TypeScript source (no build step)
  src/types.ts             section 4, verbatim
  src/rules.ts             section 5
  src/geo.ts               section 6
  src/index.ts             re-exports
server/                 A  @ghostmile/server (Express 5, Node 24, tsx)
  seed/route.json          committed: RouteInfo for Route 66, Seligman to Kingman
  seed/places.json         committed: place definitions (SEED.md)
  seed/ghosts.json         committed: ghost definitions (SEED.md)
  seed/audio/<id>.mp3      committed after seed:audio
  data/                    runtime, gitignored: db.json, audio/
web/                    B  @ghostmile/web (Vite, React 19)
  src/app/                 B  router, providers, layout
  src/ui/                  B  RouteMap, AppHeader, shared controls
  src/lib/                 B  api client, demo clock, player
  src/styles/              B  tokens.css, base.css (from DESIGN.md)
  src/drive/               B  Drive + Listen
  src/keeper/              B  KeeperPanel, context builder, client tools
  src/leave/               B  Leave
  src/archive/             A  dashboard pages
  public/sfx/arrival.mp3   A  written by seed:audio
agent/                  B  @ghostmile/agent: Keeper config as code, prompt, push script
```

One cross-boundary edit is allowed: when the dashboard lands, A adds the single `/archive/*` route entry to `web/src/app/routes.tsx`. Everything else in another agent's area goes through a message to its owner.

### Order and dependencies

```mermaid
flowchart LR
  A0["A0 workspace + shared"] --> A1["A1 road"]
  A1 --> A2["A2 store + read API"]
  A2 --> A3["A3 write API"]
  A2 --> A4["A4 keeper session + stats"]
  A0 --> B0["B0 web scaffold"]
  B0 --> B1["B1 drive"]
  A2 --> B1
  B1 --> B2["B2 listen"]
  B0 --> B3["B3 keeper"]
  A4 --> B3
  A3 --> B4["B4 leave"]
  B2 --> B4
  B0 --> A5["A5 dashboard"]
  A4 --> A5
  B3 --> B5["B5 join + demo pass"]
  A5 --> B5
  B4 --> B5
  A2 -.->|"user go-ahead"| A6["A6 seed audio"]
```

B can write `agent/prompt.md` and the agent config while A0 is in progress; nothing else in B starts before A0 lands.

## 2. Scripts (root `package.json`)

| Script | Does | Credits |
|---|---|---|
| `npm run dev` | `concurrently` server (`:8787`, `tsx watch`) and web (`:5173`, Vite) | none |
| `npm run seed` | builds `server/data/db.json` from `server/seed/*`; copies seed mp3s that exist | none |
| `npm run reset` | same as `seed`, plus deletes non-seed audio in `server/data/audio/` | none |
| `npm run seed:audio` | generates missing `server/seed/audio/<id>.mp3` and `web/public/sfx/arrival.mp3`, then runs `seed` | **yes, once** |
| `npm run keeper:push` | creates or updates the Keeper agent from `agent/` | none |
| `npm test` | `vitest run` in shared, server, web | none |
| `npm run typecheck` | `tsc --noEmit` in every workspace | none |

## 3. Environment (root `.env`; Vite reads it with `envDir: '..'`)

| Variable | Used by | Value |
|---|---|---|
| `ELEVENLABS_API_KEY` | server, agent | exists already |
| `KEEPER_AGENT_ID` | server | printed by the first `npm run keeper:push`; B adds it |
| `VITE_VOICE` | web, server, agent | `false` until voice is switched on |
| `PORT` | server | `8787` |
| `DEMO_MODE` | server | `1`: honor `X-Demo-Now` |

The server loads the file with `tsx watch --env-file=../.env src/index.ts`.

## 4. `shared/src/types.ts` (A0 commits this verbatim)

```ts
export type Lifetime = 'ephemeral' | 'echo' | 'memory';

export const LIFETIME_MS: Record<Lifetime, number | null> = {
  ephemeral: 24 * 60 * 60 * 1000,
  echo: 30 * 24 * 60 * 60 * 1000,
  memory: null,
};

/** UI labels for lifetimes. */
export const LIFETIME_LABEL: Record<Lifetime, string> = {
  ephemeral: 'A day',
  echo: 'A month',
  memory: 'Stays',
};

export const THEMES = [
  'leaving', 'home', 'love', 'loss', 'family', 'strange',
  'warning', 'advice', 'gratitude', 'beginnings', 'regret', 'solitude',
] as const;
export type Theme = (typeof THEMES)[number];

/** open: playable. sealed: exists, content withheld. faded: expired, tombstone only. */
export type GhostState = 'open' | 'sealed' | 'faded';

export type LngLat = [lng: number, lat: number];

export interface Place {
  id: string;                 // slug: "peach-springs", "mile-50"
  name: string;               // "Peach Springs", "Mile 50"
  mile: number;               // distance along the route from its start, 1 decimal
  lat: number;
  lng: number;
  radiusM: number;
}

/** Stored record in server/data/db.json. Never sent to the browser as-is. */
export interface Ghost {
  id: string;                 // "g_" + 8 chars of [a-z0-9]; seeds use readable ids
  placeId: string;
  threadId: string;           // id of the thread's root; a root has threadId === id
  replyToId: string | null;   // the voice this one answers; same thread
  createdAt: string;          // ISO 8601, UTC
  lifetime: Lifetime;
  expiresAt: string | null;   // (sealedUntil ?? createdAt) + LIFETIME_MS[lifetime]; null for memory
  sealedUntil: string | null; // time capsule: content withheld until this instant
  themes: Theme[];            // 0 to 2
  language: string;           // ISO 639-3 as Scribe returns it: "eng", "jpn"
  transcript: string;
  audioFile: string | null;   // file name in server/data/audio; null = typed ghost or seed audio not generated
  durationSec: number;        // audio length, or estimateDurationSec(transcript) when there is no audio
  seeded: boolean;
}

/** A ghost as the API returns it, evaluated at the request's "now". */
export interface GhostView {
  id: string;
  placeId: string;
  threadId: string;
  replyToId: string | null;
  createdAt: string;
  lifetime: Lifetime;
  expiresAt: string | null;
  sealedUntil: string | null;
  themes: Theme[];
  language: string;
  durationSec: number;
  seeded: boolean;
  state: GhostState;
  transcript: string | null;  // null unless state === 'open'
  audioUrl: string | null;    // "/audio/<file>" when open and audio exists
}

export interface ThreadView {
  id: string;                 // root ghost id
  placeId: string;
  ghosts: GhostView[];        // createdAt ascending; faded members kept as tombstones
  openCount: number;
  lastActivityAt: string;     // newest createdAt among open and sealed members
}

export interface PlaceSummary extends Place {
  counts: { open: number; sealed: number; faded: number };
  themes: Theme[];            // top 3 by count among open + sealed, ties by THEMES order
  lastActivityAt: string | null;
}

export interface PlaceDetail {
  place: PlaceSummary;
  threads: ThreadView[];      // openCount desc, then lastActivityAt desc
}

export interface RouteInfo {
  id: string;                 // "route-66-az"
  name: string;               // "Route 66, Seligman to Kingman"
  lengthMiles: number;
  coordinates: LngLat[];
  cumMiles: number[];         // same length as coordinates; cumMiles[0] === 0
}

/** Multipart fields of POST /api/ghosts. Exactly one of `text` or the `audio` file part. */
export interface NewGhostFields {
  placeId?: string;           // an existing place
  lat?: number;               // current position when there is no placeId; snapped, never stored
  lng?: number;
  replyToId?: string;         // when set, place and thread come from this ghost
  lifetime: Lifetime;
  sealedUntil?: string;       // ISO; must be after now
  themes?: string;            // comma-separated Theme values, at most 2
  text?: string;              // typed ghost, 3 to 600 chars
}

export interface KeeperSession {
  mode: 'text' | 'voice';
  signedUrl?: string;         // text mode, websocket
  conversationToken?: string; // voice mode, WebRTC
}

export interface TimelineMark {
  ghostId: string;
  placeId: string;
  mile: number;
  threadId: string;
  replyToId: string | null;
  createdAt: string;
  expiresAt: string | null;
  sealedUntil: string | null;
  lifetime: Lifetime;
  state: GhostState;
  themes: Theme[];
  seeded: boolean;
}

export interface ArchiveStats {
  now: string;
  totals: {
    open: number;
    sealed: number;
    faded: number;
    places: number;            // places with at least one open or sealed ghost
    conversations: number;     // threads with 2 or more open voices
    languages: string[];       // ISO 639-3 of open ghosts, most frequent first
  };
  themes: { theme: Theme; count: number }[];   // open + sealed, count desc, zero counts omitted
  lifetimes: Record<Lifetime, number>;         // open + sealed
  longestConversation: {
    threadId: string; placeId: string; placeName: string;
    voices: number; firstAt: string; lastAt: string;
  } | null;
  oldestOpen: { ghostId: string; placeId: string; placeName: string; createdAt: string } | null;
  nextUnseal: { ghostId: string; placeId: string; placeName: string; sealedUntil: string } | null;
  fadingSoon: { ghostId: string; placeId: string; placeName: string; expiresAt: string }[]; // open, expires within 72 h, soonest first
  timeline: TimelineMark[];                    // every ghost that exists at now, faded included
  fragment: {
    ghostId: string; placeId: string; placeName: string; mile: number;
    createdAt: string; text: string;
  } | null;
}

export type ApiErrorCode =
  | 'bad_request' | 'not_found' | 'not_open' | 'too_long' | 'too_short'
  | 'empty' | 'off_road' | 'upstream';

export interface ApiError {
  error: string;              // human sentence, safe to show
  code: ApiErrorCode;
}
```

## 5. `shared/src/rules.ts` (A implements, with tests)

| Function | Behavior |
|---|---|
| `expiresAtFor(createdAt, lifetime, sealedUntil): string \| null` | `(sealedUntil ?? createdAt) + LIFETIME_MS[lifetime]`, or null for `memory`. |
| `ghostState(g, now): GhostState \| null` | `null` if `createdAt > now` (does not exist yet at this demo time). `faded` if `expiresAt` and `now >= expiresAt`. `sealed` if `sealedUntil` and `now < sealedUntil`. Otherwise `open`. |
| `toView(g, now): GhostView \| null` | Applies `ghostState`; withholds `transcript` and `audioUrl` unless open. |
| `buildThreads(ghosts, now): ThreadView[]` | Groups by `threadId`, drops non-existent ghosts, drops threads with no open or sealed member, sorts per `PlaceDetail.threads`. |
| `summarizePlace(place, ghosts, now): PlaceSummary` | Counts and top themes. |
| `estimateDurationSec(text): number` | `max(3, round(words / 2.6))`. |
| `stripAudioTags(text): string` | Removes `[...]` tags and collapses spaces. |
| `firstSentence(text, max = 140): string` | Up to the first `.`, `!` or `?` followed by a space; cut at `max` with an ellipsis. |
| `fragmentOfDay(ghosts, places, now)` | Candidates: open, `memory`, `eng`, sorted by id. Index: UTC day number of `now` mod count. Text: `firstSentence(transcript)`. |

## 6. `shared/src/geo.ts` (A implements, with tests)

| Function | Behavior |
|---|---|
| `haversineM(a: LngLat, b: LngLat): number` | Great-circle distance in metres. |
| `pointAtMile(route, mile): LngLat` | Interpolated along `coordinates` using `cumMiles`; clamps to the ends. |
| `bearingAtMile(route, mile): number` | Degrees clockwise from north, for the car marker. |
| `snapToRoute(route, p: LngLat): { mile: number; distanceM: number }` | Nearest point on any segment (equirectangular projection per segment is accurate enough at this scale). |

## 7. HTTP API (A)

Every `/api` request may carry `X-Demo-Now: <ISO>`. With `DEMO_MODE=1` it replaces the server clock for that request: reads, writes and `createdAt` of new ghosts. Errors are JSON `ApiError` with the status below.

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/health` | | `{ ok: true, voice: boolean, now: string }` |
| GET | `/api/route` | | `RouteInfo` |
| GET | `/api/places` | | `PlaceSummary[]`, mile ascending, including places with zero visible ghosts |
| GET | `/api/places/:id` | | `PlaceDetail`; 404 `not_found` |
| POST | `/api/ghosts` | multipart: `NewGhostFields` + optional `audio` file | 201 `GhostView` |
| GET | `/api/stats` | | `ArchiveStats` |
| POST | `/api/keeper/session` | | `KeeperSession`; 502 `upstream` |
| POST | `/api/demo/reset` | | 204; same as `npm run reset` (only with `DEMO_MODE=1`) |
| GET | `/audio/:file` | | `audio/mpeg`, static from `server/data/audio/` |

`POST /api/ghosts` rules, in order:

1. `lifetime` missing or unknown, `themes` with an unknown value or more than 2, both or neither of `text`/`audio`, `sealedUntil` not after now: 400 `bad_request`.
2. `replyToId` given: it must exist (404 `not_found`) and be open now (409 `not_open`). Place and thread come from it; `placeId`, `lat`, `lng` are ignored.
3. Else `placeId` given: it must exist (404 `not_found`).
4. Else `lat`/`lng`: the first place whose radius contains the point; otherwise `snapToRoute`; farther than 2,000 m from the route: 422 `off_road`; otherwise place `mile-<round(mile)>`, created if missing: name `Mile <n>`, position `pointAtMile(n)`, radius 800 m.
5. `text`: trimmed length 3 to 600, else 422 `too_short` / `too_long`. Language `eng`, no audio, `durationSec = estimateDurationSec(text)`.
6. `audio` (at most 10 MB; webm, ogg, mp4 or mpeg): ffmpeg to mono 44.1 kHz 96 kbps mp3; duration under 1 s or over 62 s: 422 `too_short` / `too_long`. Scribe v3: no words: 422 `empty`; failure: 502 `upstream`. Temp files are deleted on every error.
7. Store with `expiresAt` from `expiresAtFor`, return `toView`.

## 8. The Keeper (B)

The ElevenLabs agent "Ghost Mile Keeper". Config lives in `agent/`; its id in `KEEPER_AGENT_ID`.

**Session.** The browser calls `POST /api/keeper/session`. Server, by `VITE_VOICE`:
- `false`: `client.conversationalAi.conversations.getSignedUrl({ agentId })` → `{ mode: 'text', signedUrl }`. Browser: `startSession({ signedUrl, textOnly: true, ... })`.
- `true`: `client.conversationalAi.conversations.getWebrtcToken({ agentId })` → `{ mode: 'voice', conversationToken }`. Browser: `startSession({ conversationToken, ... })`.

**Dynamic variables** (all strings, sent at session start):

| Name | Place scope | Road scope |
|---|---|---|
| `scope` | `place` | `road` |
| `opening_line` | "This is Peach Springs, mile 37. Four voices were left here. What would you like to know?" | "This is the whole road, Seligman to Kingman. Seventeen voices are on it. Where should we start?" |
| `place_name` | place name | `Route 66` |
| `place_id` | place id | `none` |
| `today` | demo-clock date in words, e.g. "Monday 30 November 2026" | same |
| `just_heard` | ids played at this place this visit, comma-separated, or `none` | `none` |
| `place_archive` | format below | `none` |
| `road_archive` | format below | format below |

`place_archive` format (built by `web/src/keeper/context.ts` from `PlaceDetail`):

```
CONVERSATION (3 voices, September 2024 to August 2026)
- [g_ps_hometown] 14 September 2024. Lifetime: stays. Language: eng. 24 s. Themes: leaving, home.
  "I think I'm going to leave my hometown. ..."
- [g_ps_reply1] 2 March 2025. Answers g_ps_hometown. Lifetime: stays. Language: eng. 21 s.
  "To the person who was terrified. ..."
SINGLE VOICES
- [g_hb_capsule] Sealed until 1 June 2027. You do not know what it says.
- [g_xyz12345] Faded on 3 January 2026. It is gone; you only know it existed.
```

`road_archive`: one block per place in mile order, the current place excluded in place scope:

```
## Grand Canyon Caverns, mile 24.6: 3 open, 0 sealed
- [g_cav_trucker] 27 July 2023. Themes: strange. "Two in the morning, I'm hauling produce west, and there's a man standing by the caverns sign in a full suit."
```

Sealed transcripts are never in either string: the API does not send them.

**Client tools** (registered in the browser with `useConversationClientTool`, declared in the agent config):

| Tool | Parameters | expects_response | Client behavior and return value |
|---|---|---|---|
| `play_ghost` | `ghost_id: string` (required) | true, `response_timeout_secs: 90` | Only ghosts open at the current place. Pauses the arrival queue; voice mode: waits until the Keeper stops speaking (max 4 s) and mutes the mic. Plays the audio, or shows the transcript for `durationSec` when there is no audio. Returns `{ ok: true, played: 'audio' \| 'text', skipped: boolean }` or `{ ok: false, reason: 'not_here' \| 'sealed' \| 'faded' \| 'unknown' }`. |
| `open_recorder` | `reply_to_ghost_id?: string` | false | Ends the session after 1.5 s and opens `/leave` for the current place (and reply). |
| `show_place` | `place_id: string` (required) | false | Map flies to and highlights the place. Used in road scope. |
| `end_call` | built-in | | |
