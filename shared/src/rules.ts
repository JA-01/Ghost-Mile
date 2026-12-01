import { LIFETIME_MS, THEMES } from './types.ts';
import type {
  ArchiveStats, Ghost, GhostState, GhostView, Lifetime, Place, PlaceSummary, Theme, ThreadView,
} from './types.ts';

export function expiresAtFor(createdAt: string, lifetime: Lifetime, sealedUntil: string | null): string | null {
  const ms = LIFETIME_MS[lifetime];
  if (ms === null) return null;
  return new Date(Date.parse(sealedUntil ?? createdAt) + ms).toISOString();
}

export function ghostState(
  g: Pick<Ghost, 'createdAt' | 'expiresAt' | 'sealedUntil'>,
  now: Date,
): GhostState | null {
  const t = now.getTime();
  if (Date.parse(g.createdAt) > t) return null;
  if (g.expiresAt && t >= Date.parse(g.expiresAt)) return 'faded';
  if (g.sealedUntil && t < Date.parse(g.sealedUntil)) return 'sealed';
  return 'open';
}

export function toView(g: Ghost, now: Date): GhostView | null {
  const state = ghostState(g, now);
  if (state === null) return null;
  const open = state === 'open';
  return {
    id: g.id,
    placeId: g.placeId,
    threadId: g.threadId,
    replyToId: g.replyToId,
    createdAt: g.createdAt,
    lifetime: g.lifetime,
    expiresAt: g.expiresAt,
    sealedUntil: g.sealedUntil,
    themes: g.themes,
    language: g.language,
    durationSec: g.durationSec,
    seeded: g.seeded,
    state,
    transcript: open ? g.transcript : null,
    audioUrl: open && g.audioFile !== null ? '/audio/' + g.audioFile : null,
  };
}

export function buildThreads(ghosts: Ghost[], now: Date): ThreadView[] {
  const groups = new Map<string, GhostView[]>();
  for (const g of ghosts) {
    const v = toView(g, now);
    if (!v) continue;
    const list = groups.get(v.threadId);
    if (list) list.push(v);
    else groups.set(v.threadId, [v]);
  }
  const threads: ThreadView[] = [];
  for (const [id, views] of groups) {
    views.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    const newest = views.filter((v) => v.state !== 'faded').at(-1);
    if (!newest) continue;
    threads.push({
      id,
      placeId: views[0]!.placeId,
      ghosts: views,
      openCount: views.filter((v) => v.state === 'open').length,
      lastActivityAt: newest.createdAt,
    });
  }
  return threads.sort(
    (a, b) => b.openCount - a.openCount || Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt),
  );
}

export function summarizePlace(place: Place, ghosts: Ghost[], now: Date): PlaceSummary {
  const counts = { open: 0, sealed: 0, faded: 0 };
  const themeCounts = new Map<Theme, number>();
  let last: number | null = null;
  for (const g of ghosts) {
    if (g.placeId !== place.id) continue;
    const state = ghostState(g, now);
    if (state === null) continue;
    counts[state]++;
    if (state === 'faded') continue;
    for (const t of g.themes) themeCounts.set(t, (themeCounts.get(t) ?? 0) + 1);
    const c = Date.parse(g.createdAt);
    if (last === null || c > last) last = c;
  }
  const themes = THEMES.filter((t) => themeCounts.has(t))
    .sort((a, b) => themeCounts.get(b)! - themeCounts.get(a)!)
    .slice(0, 3);
  return {
    ...place,
    counts,
    themes,
    lastActivityAt: last === null ? null : new Date(last).toISOString(),
  };
}

/** Scripts written without spaces between words; two characters count as one word. */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;

export function estimateDurationSec(text: string): number {
  const cjk = text.match(CJK)?.length ?? 0;
  const words = text.replace(CJK, ' ').split(/\s+/).filter(Boolean).length + cjk / 2;
  return Math.max(3, Math.round(words / 2.6));
}

export function stripAudioTags(text: string): string {
  return text.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
}

export function firstSentence(text: string, max = 140): string {
  const trimmed = text.trim();
  const m = /[.!?](?=\s)/.exec(trimmed);
  const sentence = m ? trimmed.slice(0, m.index + 1) : trimmed;
  if (sentence.length <= max) return sentence;
  const space = sentence.lastIndexOf(' ', max);
  return sentence.slice(0, space > 0 ? space : max) + '…';
}

export function fragmentOfDay(ghosts: Ghost[], places: Place[], now: Date): ArchiveStats['fragment'] {
  const placeById = new Map(places.map((p) => [p.id, p]));
  const candidates = ghosts
    .filter((g) =>
      g.lifetime === 'memory' && g.language === 'eng' && placeById.has(g.placeId) && ghostState(g, now) === 'open')
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (candidates.length === 0) return null;
  const g = candidates[Math.floor(now.getTime() / 86_400_000) % candidates.length]!;
  const place = placeById.get(g.placeId)!;
  return {
    ghostId: g.id,
    placeId: g.placeId,
    placeName: place.name,
    mile: place.mile,
    createdAt: g.createdAt,
    text: firstSentence(g.transcript),
  };
}
