import { constants, readFileSync } from 'node:fs';
import { access, copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Ghost, Place, RouteInfo } from '@ghostmile/shared';
import { ApiFail } from './errors.ts';
import { AUDIO_DIR, DB_FILE, ROUTE_FILE, SEED_AUDIO_DIR } from './paths.ts';
import { createPostgresStore } from './postgres.ts';
import type { PostgresStore } from './postgres.ts';
import { buildDb, removeUserRecordings, saveLocalDb } from './seed.ts';

export interface Db {
  version: 1;
  places: Place[];
  ghosts: Ghost[];
}

let localDb: Db | undefined;
let route: RouteInfo | undefined;
let writes: Promise<unknown> = Promise.resolve();
let hostedDb: PostgresStore | undefined;

function postgres() {
  const connectionString = process.env.DATABASE_URL;
  if (connectionString) return hostedDb ??= createPostgresStore(connectionString);
  if (process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'production') {
    throw new ApiFail(503, 'upstream', 'Configure DATABASE_URL for this Vercel environment and redeploy.');
  }
}

function queueWrite<T>(work: () => Promise<T>): Promise<T> {
  const next = writes.then(work);
  writes = next.catch(() => {});
  return next;
}

// Caller holds the local write queue when initializing the snapshot.
async function loadLocalDb(): Promise<Db> {
  if (localDb) return localDb;
  try {
    localDb = JSON.parse(await readFile(DB_FILE, 'utf8')) as Db;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const db = buildDb(new Date());
    await saveLocalDb(db);
    localDb = db;
  }
  return localDb;
}

export async function getDb(): Promise<Db> {
  const hosted = postgres();
  if (hosted) return hosted.getDb();
  return localDb ?? queueWrite(loadLocalDb);
}

export async function updateDb<T>(change: (db: Db) => T, audio?: { file: string; path: string }): Promise<T> {
  const hosted = postgres();
  if (hosted) return hosted.updateDb(change, audio);
  return queueWrite(async () => {
    const db = structuredClone(await loadLocalDb());
    const result = change(db);
    let copiedPath: string | undefined;
    try {
      if (audio) {
        await mkdir(AUDIO_DIR, { recursive: true });
        const path = join(AUDIO_DIR, audio.file);
        await copyFile(audio.path, path, constants.COPYFILE_EXCL);
        copiedPath = path;
      }
      await saveLocalDb(db);
    } catch (error) {
      if (copiedPath) await rm(copiedPath, { force: true });
      throw error;
    }
    localDb = db;
    return result;
  });
}

export async function resetArchive(now: Date): Promise<void> {
  const hosted = postgres();
  if (hosted) return hosted.resetArchive(now);
  await queueWrite(async () => {
    const db = buildDb(now);
    await saveLocalDb(db);
    localDb = db;
    await removeUserRecordings(db);
  });
}

async function openLocal(path: string): Promise<{ path: string } | null> {
  try {
    await access(path, constants.R_OK);
    return { path };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export async function openRecording(file: string, seeded: boolean): Promise<{ path: string } | { bytes: Buffer } | null> {
  const hosted = postgres();
  if (seeded) {
    return await openLocal(join(SEED_AUDIO_DIR, file)) ?? openLocal(join(AUDIO_DIR, file));
  }
  if (hosted) return hosted.openRecording(file);
  return openLocal(join(AUDIO_DIR, file));
}

export function getRoute(): RouteInfo {
  route ??= JSON.parse(readFileSync(ROUTE_FILE, 'utf8')) as RouteInfo;
  return route;
}
