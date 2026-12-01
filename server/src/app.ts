import { ghostState } from '@ghostmile/shared';
import express from 'express';
import type { Express } from 'express';
import { ApiFail, errorHandler } from './errors.ts';
import { nowOf } from './clock.ts';
import { ghostsRouter } from './routes/ghosts.ts';
import { keeperRouter } from './routes/keeper.ts';
import { readRouter } from './routes/read.ts';
import { statsRouter } from './routes/stats.ts';
import { getDb, openRecording } from './store.ts';

const recordingNotFound = () => new ApiFail(404, 'not_found', 'There is no such recording.');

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
  app.get('/audio/:file', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const now = nowOf(req, req.query.now);
    const { file } = req.params;
    const { ghosts } = await getDb();
    const ghost = ghosts.find((g) => g.audioFile === file);
    if (!ghost || ghostState(ghost, now) !== 'open') throw recordingNotFound();
    const recording = await openRecording(file, ghost.seeded);
    if (!recording) throw recordingNotFound();

    res.type('audio/mpeg');
    if ('path' in recording) {
      res.sendFile(recording.path, (err) => {
        if (!err) return;
        if (res.headersSent) {
          res.destroy(err);
          return;
        }
        const status = (err as Error & { status?: number }).status;
        if (status === 404) next(recordingNotFound());
        else if (status === 416) res.status(416).end();
        else next(err);
      });
      return;
    }

    const { bytes } = recording;
    const size = bytes.length;
    res.set('Accept-Ranges', 'bytes');
    // Ignore If-Range requests: the buffered response has no validator to match.
    const ranges = !req.get('if-range') && /^bytes=/i.test(req.get('range') ?? '')
      ? req.range(size, { combine: true })
      : undefined;
    if (ranges === -1) {
      res.status(416).set('Content-Range', `bytes */${size}`).end();
    } else if (ranges && ranges !== -2 && ranges.length === 1) {
      const { start, end } = ranges[0]!;
      res.status(206).set({
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(end - start + 1),
      }).end(bytes.subarray(start, end + 1));
    } else {
      res.set('Content-Length', String(size)).end(bytes);
    }
  });
  app.use('/audio', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next(recordingNotFound());
  });
  app.use('/api', (_req, _res, next) => next(new ApiFail(404, 'not_found', 'There is no such API path.')));
  app.use(errorHandler);
  return app;
}

export default createApp();
