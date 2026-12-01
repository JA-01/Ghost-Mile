import { existsSync, readFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import type { Ghost, Place, RouteInfo } from '@ghostmile/shared';
import { DB_FILE, ROUTE_FILE } from './paths.ts';
import { writeSeed } from './seed.ts';

export interface Db {
  version: 1;
  places: Place[];
  ghosts: Ghost[];
}

let db: Db | undefined;
let route: RouteInfo | undefined;
let writes: Promise<void> = Promise.resolve();

export function getDb(): Db {
  db ??= existsSync(DB_FILE) ? (JSON.parse(readFileSync(DB_FILE, 'utf8')) as Db) : writeSeed(false, new Date());
  return db;
}

/** Queues an atomic write of the current db; writes never overlap. */
export function saveDb(): Promise<void> {
  const next = writes.then(async () => {
    const tmp = `${DB_FILE}.tmp`;
    await writeFile(tmp, JSON.stringify(getDb(), null, 2));
    await rename(tmp, DB_FILE);
  });
  writes = next.catch(() => {});
  return next;
}

export function replaceDb(next: Db): void {
  db = next;
}

export function getRoute(): RouteInfo {
  route ??= JSON.parse(readFileSync(ROUTE_FILE, 'utf8')) as RouteInfo;
  return route;
}
