import { randomInt } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  LIFETIME_MS, THEMES,
  estimateDurationSec, expiresAtFor, ghostState, haversineM, pointAtMile, snapToRoute, toView,
} from '@ghostmile/shared';
import type { Ghost, GhostView, Lifetime, Place, Theme } from '@ghostmile/shared';
import { transcodeToMp3, transcribe } from './audio.ts';
import { ApiFail } from './errors.ts';
import { AUDIO_DIR } from './paths.ts';
import { getDb, getRoute, saveDb } from './store.ts';

export interface NewGhostInput {
  fields: Record<string, unknown>;
  file?: { path: string; mimetype: string; size: number };
}

const AUDIO_TYPES = ['audio/webm', 'video/webm', 'audio/ogg', 'audio/mp4', 'video/mp4', 'audio/mpeg'];
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

const bad = (message: string) => new ApiFail(400, 'bad_request', message);

/** Body values arrive as strings (multipart/urlencoded) or numbers (JSON); empty means absent. */
function str(v: unknown): string | undefined {
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string' && v !== '') return v;
  return undefined;
}

function newId(): string {
  let id = 'g_';
  for (let i = 0; i < 8; i++) id += ID_CHARS[randomInt(ID_CHARS.length)];
  return id;
}

function parseThemes(raw: string | undefined): Theme[] {
  if (raw === undefined) return [];
  const themes = [...new Set(raw.split(',').map((t) => t.trim()).filter((t) => t !== ''))];
  for (const t of themes) {
    if (!(THEMES as readonly string[]).includes(t)) throw bad(`"${t}" is not a known theme.`);
  }
  if (themes.length > 2) throw bad('Choose at most two themes.');
  return themes as Theme[];
}

/** Resolves the target place; `created` is a new mile place not yet in the db. */
function resolvePlace(
  fields: Record<string, unknown>,
  now: Date,
): { place: Place; created: boolean; threadId: string | null; replyToId: string | null } {
  const db = getDb();

  const replyToId = str(fields.replyToId);
  if (replyToId !== undefined) {
    const parent = db.ghosts.find((g) => g.id === replyToId);
    const state = parent ? ghostState(parent, now) : null;
    if (!parent || state === null) throw new ApiFail(404, 'not_found', 'The voice you are answering does not exist.');
    if (state !== 'open') throw new ApiFail(409, 'not_open', 'That voice cannot be answered right now.');
    const place = db.places.find((p) => p.id === parent.placeId)!;
    return { place, created: false, threadId: parent.threadId, replyToId };
  }

  const placeId = str(fields.placeId);
  if (placeId !== undefined) {
    const place = db.places.find((p) => p.id === placeId);
    if (!place) throw new ApiFail(404, 'not_found', 'That place does not exist.');
    return { place, created: false, threadId: null, replyToId: null };
  }

  const latRaw = str(fields.lat);
  const lngRaw = str(fields.lng);
  if (latRaw === undefined && lngRaw === undefined) throw bad('Say where this voice belongs: a place, a position, or a voice to answer.');
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (latRaw === undefined || lngRaw === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw bad('The position needs a valid latitude and longitude.');
  }

  const inside = db.places.find((p) => haversineM([p.lng, p.lat], [lng, lat]) <= p.radiusM);
  if (inside) return { place: inside, created: false, threadId: null, replyToId: null };

  const route = getRoute();
  const snap = snapToRoute(route, [lng, lat]);
  if (snap.distanceM > 2000) throw new ApiFail(422, 'off_road', 'You are too far from the road to leave a voice here.');
  const n = Math.round(snap.mile);
  const id = `mile-${n}`;
  const existing = db.places.find((p) => p.id === id);
  if (existing) return { place: existing, created: false, threadId: null, replyToId: null };
  const [pLng, pLat] = pointAtMile(route, n);
  const place: Place = {
    id,
    name: `Mile ${n}`,
    mile: n,
    lat: Math.round(pLat * 1e6) / 1e6,
    lng: Math.round(pLng * 1e6) / 1e6,
    radiusM: 800,
  };
  return { place, created: true, threadId: null, replyToId: null };
}

export async function createGhost(input: NewGhostInput, now: Date): Promise<GhostView> {
  const { fields, file } = input;

  // Rule 1
  const lifetimeRaw = str(fields.lifetime);
  if (lifetimeRaw === undefined) throw bad('Choose how long this voice should last.');
  if (!Object.hasOwn(LIFETIME_MS, lifetimeRaw)) throw bad(`"${lifetimeRaw}" is not a known lifetime.`);
  const lifetime = lifetimeRaw as Lifetime;
  const themes = parseThemes(str(fields.themes));
  const rawText = str(fields.text);
  if (rawText !== undefined && file) throw bad('Send either text or a recording, not both.');
  if (rawText === undefined && !file) throw bad('Send either text or a recording.');
  if (file && !AUDIO_TYPES.includes(file.mimetype.split(';')[0]!.trim().toLowerCase())) {
    throw bad('That recording format is not supported. Use webm, ogg, mp4 or mpeg.');
  }
  const sealedRaw = str(fields.sealedUntil);
  let sealedUntil: string | null = null;
  if (sealedRaw !== undefined) {
    const t = Date.parse(sealedRaw);
    if (Number.isNaN(t)) throw bad('The seal date could not be read.');
    if (t <= now.getTime()) throw bad('The seal date must be in the future.');
    sealedUntil = new Date(t).toISOString();
  }

  // Rules 2 to 4
  const target = resolvePlace(fields, now);

  const id = newId();
  let transcript: string;
  let language: string;
  let audioFile: string | null;
  let durationSec: number;

  if (rawText !== undefined) {
    // Rule 5
    transcript = rawText.trim();
    if (transcript.length < 3) throw new ApiFail(422, 'too_short', 'Write at least a few words.');
    if (transcript.length > 600) throw new ApiFail(422, 'too_long', 'Keep it under 600 characters.');
    language = 'eng';
    audioFile = null;
    durationSec = estimateDurationSec(transcript);
  } else {
    // Rule 6
    audioFile = `${id}.mp3`;
    const outPath = join(AUDIO_DIR, audioFile);
    await mkdir(AUDIO_DIR, { recursive: true });
    try {
      durationSec = Math.round((await transcodeToMp3(file!.path, outPath)) * 10) / 10;
      ({ text: transcript, language } = await transcribe(outPath));
    } catch (err) {
      await rm(outPath, { force: true });
      throw err;
    }
  }

  // Rule 7
  const db = getDb();
  if (target.created) {
    const at = db.places.findIndex((p) => p.mile > target.place.mile);
    db.places.splice(at === -1 ? db.places.length : at, 0, target.place);
  }
  const createdAt = now.toISOString();
  const ghost: Ghost = {
    id,
    placeId: target.place.id,
    threadId: target.threadId ?? id,
    replyToId: target.replyToId,
    createdAt,
    lifetime,
    expiresAt: expiresAtFor(createdAt, lifetime, sealedUntil),
    sealedUntil,
    themes,
    language,
    transcript,
    audioFile,
    durationSec,
    seeded: false,
  };
  db.ghosts.push(ghost);
  await saveDb();
  return toView(ghost, now)!;
}
