# MVP part A: the Archive

You build the backend and the dashboard. Agent B builds the traveler app and the Keeper in parallel. Spec: `docs/CONTRACT.md`. Content: `docs/SEED.md`. Look: `DESIGN.md`.

**You own:** root files, `shared/`, `server/`, `web/src/archive/`, `web/public/sfx/`. Touch nothing else; message B instead.
**Credits:** free tier. Don't run `seed:audio` or Scribe until the user says so.

## Get done, in order

1. **Workspace + `shared/`** (B is waiting on this): npm workspaces, shared types/rules/geo from the contract, tests for the lifetime and visibility rules. Tell B when it lands.
2. **The road:** fetch Route 66 from OSRM once, commit it, snap the 6 places to it.
3. **Server + store:** Express, data in `server/data/db.json` + `server/data/audio/`. Read endpoints, demo clock header, `npm run seed` / `reset` from `SEED.md` (transcripts only, no credits).
4. **Leaving ghosts:** `POST /api/ghosts`: typed text now; recordings (ffmpeg → Scribe) for voice mode. Replies, lifetimes, seal dates, snapping to places.
5. **Keeper session + stats:** `/api/keeper/session` (signed URL in text mode), `/api/stats`.
6. **Dashboard** (`/archive`, `/archive/heard`), a better take on the reference screenshots: full-height night map with a side rail instead of popups; *The road in time* chart (mile × time, one line per ghost) as the centerpiece; theme counts, computed facts, one fragment of the day with **Drive here**. No logins, names or profiles. Use the Hallmark skill under `DESIGN.md`.
7. **Seed audio** (only on the user's go-ahead): `npm run seed:audio` generates the 17 clips and the arrival sound.

## Done when

`npm test` and `npm run typecheck` pass, the curl checks for places, leaving a ghost and stats work, and both dashboard pages render live data.
