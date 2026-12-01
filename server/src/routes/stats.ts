import { Router } from 'express';
import { nowOf } from '../clock.ts';
import { computeStats } from '../stats.ts';
import { getDb } from '../store.ts';

export const statsRouter = Router();

statsRouter.get('/api/stats', async (req, res) => {
  const now = nowOf(req);
  res.json(computeStats(await getDb(), now));
});
