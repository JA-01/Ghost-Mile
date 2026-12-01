import type { Lifetime, Place, Theme } from '@ghostmile/shared';

export type SeedPreset = 'car' | 'roadside' | 'cavern' | 'town' | 'store';

/** One entry of server/seed/ghosts.json (SEED.md, "Ghosts"). */
export interface SeedGhost {
  id: string;
  placeId: string;
  threadId: string;            // own id for roots
  replyToId: string | null;
  /** Absolute ISO ("2024-06-09T04:40:00Z") or relative to seed time ("-17h", "-28d"). */
  createdAt: string;
  lifetime: Lifetime;
  /** Absolute ISO, relative ("+183d"), or null. */
  sealedUntil: string | null;
  themes: Theme[];
  language: string;            // ISO 639-3: "eng", "jpn"
  /** TTS input as written in SEED.md, audio tags included. Transcript = stripAudioTags(text). */
  text: string;
  voiceId: string;
  voiceName: string;
  preset: SeedPreset;
  languageCode: 'en' | 'ja';   // TTS languageCode
}

/** server/seed/places.json is Place[] (mile ascending), written by scripts/build-route.ts. */
export type SeedPlaces = Place[];

/** Resolves an absolute ISO or a relative offset ("-17h", "+183d", "-30m") against `now`. */
export function resolveSeedTime(value: string, now: Date): string {
  const m = /^([+-])(\d+)([mhd])$/.exec(value);
  if (!m) return new Date(value).toISOString();
  const unitMs = { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[3] as 'm' | 'h' | 'd'];
  const sign = m[1] === '-' ? -1 : 1;
  return new Date(now.getTime() + sign * Number(m[2]) * unitMs).toISOString();
}
