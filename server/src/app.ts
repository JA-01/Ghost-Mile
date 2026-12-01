import express from 'express';
import type { Express } from 'express';
import { ApiFail, errorHandler } from './errors.ts';
import { AUDIO_DIR } from './paths.ts';
import { ghostsRouter } from './routes/ghosts.ts';
import { keeperRouter } from './routes/keeper.ts';
import { readRouter } from './routes/read.ts';
import { statsRouter } from './routes/stats.ts';

export function createApp(): Express {
  const app = express();
  app.use((req, res, next) => {
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-Demo-Now',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json());
  app.use(readRouter, ghostsRouter, statsRouter, keeperRouter);
  app.use('/audio', express.static(AUDIO_DIR));
  app.use('/audio', (_req, _res, next) => next(new ApiFail(404, 'not_found', 'There is no such recording.')));
  app.use('/api', (_req, _res, next) => next(new ApiFail(404, 'not_found', 'There is no such API path.')));
  app.use(errorHandler);
  return app;
}
