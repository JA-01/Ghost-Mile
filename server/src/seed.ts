import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { copyFile, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { estimateDurationSec, expiresAtFor, stripAudioTags } from '@ghostmile/shared';
import type { Ghost, Place } from '@ghostmile/shared';
import { AUDIO_DIR, DATA_DIR, DB_FILE, GHOSTS_FILE, PLACES_FILE, SEED_AUDIO_DIR, SEED_DURATIONS_FILE } from './paths.ts';
import { resolveSeedTime } from './seed-types.ts';
import type { SeedGhost } from './seed-types.ts';
import type { Db } from './store.ts';

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function buildDb(now: Date): Db {
  const places = readJson<Place[]>(PLACES_FILE);
  const seeds = readJson<SeedGhost[]>(GHOSTS_FILE);
  const durations = existsSync(SEED_DURATIONS_FILE) ? readJson<Record<string, number>>(SEED_DURATIONS_FILE) : {};
  const ghosts = seeds.map((s): Ghost => {
    const createdAt = resolveSeedTime(s.createdAt, now);
    const sealedUntil = s.sealedUntil ? resolveSeedTime(s.sealedUntil, now) : null;
    const transcript = stripAudioTags(s.text);
    const hasAudio = existsSync(join(SEED_AUDIO_DIR, `${s.id}.mp3`));
    const seconds = hasAudio ? durations[s.id] : undefined;
    return {
      id: s.id,
      placeId: s.placeId,
      threadId: s.threadId,
      replyToId: s.replyToId,
      createdAt,
      lifetime: s.lifetime,
      expiresAt: expiresAtFor(createdAt, s.lifetime, sealedUntil),
      sealedUntil,
      themes: s.themes,
      language: s.language,
      transcript,
      audioFile: hasAudio ? `${s.id}.mp3` : null,
      durationSec: seconds !== undefined ? Math.round(seconds) : estimateDurationSec(transcript),
      seeded: true,
    };
  });
  return { version: 1, places, ghosts };
}

export async function saveLocalDb(db: Db): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(db, null, 2));
    await rename(tmp, DB_FILE);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

export async function removeUserRecordings(db: Db): Promise<void> {
  const seedFiles = new Set(db.ghosts.map((g) => g.audioFile));
  const files = await readdir(AUDIO_DIR).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const file of files) {
    if (!seedFiles.has(file)) await rm(join(AUDIO_DIR, file), { recursive: true, force: true });
  }
}

export async function runSeed(opts: { reset: boolean; now?: Date }): Promise<Db> {
  const db = buildDb(opts.now ?? new Date());
  await mkdir(AUDIO_DIR, { recursive: true });
  for (const { audioFile } of db.ghosts) {
    if (audioFile) await copyFile(join(SEED_AUDIO_DIR, audioFile), join(AUDIO_DIR, audioFile));
  }
  await saveLocalDb(db);
  if (opts.reset) await removeUserRecordings(db);
  return db;
}
