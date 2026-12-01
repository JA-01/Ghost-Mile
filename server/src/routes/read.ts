import { Router } from 'express';
import { buildThreads, summarizePlace } from '@ghostmile/shared';
import type { PlaceDetail, PlaceSummary } from '@ghostmile/shared';
import { nowOf } from '../clock.ts';
import { env } from '../env.ts';
import { ApiFail } from '../errors.ts';
import { runSeed } from '../seed.ts';
import { getDb, getRoute } from '../store.ts';

export const readRouter = Router();

readRouter.get('/api/health', (req, res) => {
  res.json({ ok: true, voice: env.voice, now: nowOf(req).toISOString() });
});

readRouter.get('/api/route', (_req, res) => {
  res.json(getRoute());
});

readRouter.get('/api/places', (req, res) => {
  const now = nowOf(req);
  const { places, ghosts } = getDb();
  const summaries: PlaceSummary[] = places
    .map((p) => summarizePlace(p, ghosts, now))
    .sort((a, b) => a.mile - b.mile);
  res.json(summaries);
});

readRouter.get('/api/places/:id', (req, res) => {
  const now = nowOf(req);
  const { places, ghosts } = getDb();
  const place = places.find((p) => p.id === req.params.id);
  if (!place) throw new ApiFail(404, 'not_found', 'There is no place with that id.');
  const detail: PlaceDetail = {
    place: summarizePlace(place, ghosts, now),
    threads: buildThreads(ghosts.filter((g) => g.placeId === place.id), now),
  };
  res.json(detail);
});

readRouter.post('/api/demo/reset', async (req, res) => {
  if (!env.demoMode) throw new ApiFail(404, 'not_found', 'There is no such API path.');
  await runSeed({ reset: true, now: nowOf(req) });
  res.sendStatus(204);
});
