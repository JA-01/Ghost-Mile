# Ghost Mile

A voice-based social network for places. Leave a voice on a stretch of road; whoever passes later hears it, can answer it, and can ask the Keeper, an AI archivist, about everything left there. Built for the ElevenLabs hackathon.

## Vercel deployment

Import the repository root as one project. `vercel.json` routes `/api/*` and `/audio/*` to Express; the Vite app handles the other URLs. Browser requests use relative URLs. Neither service makes internal service calls.

Set these project environment variables before deploying:

- `DATABASE_URL`: a PostgreSQL connection string. Use a separate database for previews. The server creates its archive tables and loads the bundled seed data on first use.
- `ELEVENLABS_API_KEY` and `KEEPER_AGENT_ID`: server-only credentials for the Keeper and recorded submissions.
- `VITE_VOICE=true`: enables the microphone and spoken Keeper. Set it for both builds and runtime, and configure the Keeper for voice with `npm run keeper:push`.
- Leave `DEMO_MODE` unset outside a protected demo. Setting it to `1` allows visitors to shift the archive clock and reset the shared archive. Use Deployment Protection or request controls before sharing URLs that can spend ElevenLabs credits.

For local routing, run `npx vercel@latest dev --local` from the repo root after `npm install`. With no `DATABASE_URL`, local development continues to use `server/data/`. Add a separate local database URL to exercise the hosted storage path.

Planning:

- [Plan](docs/PLAN.md): product, what changed from the pitch, MVP, extensions, extras, demo script, architecture
- [Contract](docs/CONTRACT.md): repo layout, ownership, shared types, HTTP API, the Keeper's tools
- [MVP part A, the Archive](docs/MVP-A-ARCHIVE.md): server, JSON-file store, seed pipeline, dashboard
- [MVP part B, the Drive](docs/MVP-B-DRIVE.md): traveler app and the Keeper agent
- [The demo road](docs/SEED.md): Route 66, Seligman to Kingman, and its 17 seeded voices
- [Design](DESIGN.md): the locked visual system
