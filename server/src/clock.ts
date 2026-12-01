import type { Request } from 'express';
import { env } from './env.ts';

/** In demo mode, a valid header wins over an optional caller-supplied query value. */
export function nowOf(req: Request, demoQuery?: unknown): Date {
  if (env.demoMode) {
    const header = Date.parse(req.get('x-demo-now') ?? '');
    if (!Number.isNaN(header)) return new Date(header);
    if (typeof demoQuery === 'string') {
      const query = Date.parse(demoQuery);
      if (!Number.isNaN(query)) return new Date(query);
    }
  }
  return new Date();
}
