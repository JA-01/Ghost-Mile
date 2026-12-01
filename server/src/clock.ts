import type { Request } from 'express';
import { env } from './env.ts';

/** The request's "now": X-Demo-Now when DEMO_MODE=1 and the header is a valid date, else the server clock. */
export function nowOf(req: Request): Date {
  const header = env.demoMode ? req.get('x-demo-now') : undefined;
  if (header) {
    const t = Date.parse(header);
    if (!Number.isNaN(t)) return new Date(t);
  }
  return new Date();
}
