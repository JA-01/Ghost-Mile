import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { estimateDurationSec, expiresAtFor, stripAudioTags } from '@ghostmile/shared';
import type { Ghost, Place } from '@ghostmile/shared';
import { AUDIO_DIR, DATA_DIR, DB_FILE, GHOSTS_FILE, PLACES_FILE, SEED_AUDIO_DIR, SEED_DURATIONS_FILE } from './paths.ts';
import { resolveSeedTime } from './seed-types.ts';
import type { SeedGhost } from './seed-types.ts';
import { replaceDb } from './store.ts';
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

/** Builds the seed db, installs its audio into AUDIO_DIR and writes DB_FILE. reset also removes non-seed audio. */
export function writeSeed(reset: boolean, now: Date): Db {
  mkdirSync(AUDIO_DIR, { recursive: true });
  mkdirSync(DATA_DIR, { recursive: true });
  const db = buildDb(now);
  const seedFiles = new Set<string>();
  for (const g of db.ghosts) {
    if (!g.audioFile) continue;
    seedFiles.add(g.audioFile);
    copyFileSync(join(SEED_AUDIO_DIR, g.audioFile), join(AUDIO_DIR, g.audioFile));
  }
  if (reset) {
    for (const file of readdirSync(AUDIO_DIR)) {
      if (!seedFiles.has(file)) rmSync(join(AUDIO_DIR, file), { recursive: true, force: true });
    }
  }
  writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  return db;
}

export async function runSeed(opts: { reset: boolean; now?: Date }): Promise<Db> {
  const db = writeSeed(opts.reset, opts.now ?? new Date());
  replaceDb(db);
  return db;
}
