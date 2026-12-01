import { THEMES, fragmentOfDay, ghostState } from '@ghostmile/shared';
import type { ArchiveStats, Ghost, GhostState, Lifetime, Place, Theme } from '@ghostmile/shared';
import type { Db } from './store.ts';

const FADING_WINDOW_MS = 72 * 60 * 60 * 1000;

export function computeStats(db: Db, now: Date): ArchiveStats {
  const placeById = new Map<string, Place>(db.places.map((p) => [p.id, p]));
  const placeOf = (g: Ghost) => placeById.get(g.placeId)!;

  const existing: { g: Ghost; state: GhostState }[] = [];
  for (const g of db.ghosts) {
    const state = ghostState(g, now);
    if (state) existing.push({ g, state });
  }
  const open = existing.filter((e) => e.state === 'open').map((e) => e.g);
  const sealed = existing.filter((e) => e.state === 'sealed').map((e) => e.g);
  const alive = [...open, ...sealed];

  const languageCounts = new Map<string, number>();
  for (const g of open) languageCounts.set(g.language, (languageCounts.get(g.language) ?? 0) + 1);
  const languages = [...languageCounts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([lang]) => lang);

  const themeCounts = new Map<Theme, number>();
  for (const g of alive) for (const t of g.themes) themeCounts.set(t, (themeCounts.get(t) ?? 0) + 1);
  const themes = [...themeCounts]
    .sort((a, b) => b[1] - a[1] || THEMES.indexOf(a[0]) - THEMES.indexOf(b[0]))
    .map(([theme, count]) => ({ theme, count }));

  const lifetimes: Record<Lifetime, number> = { ephemeral: 0, echo: 0, memory: 0 };
  for (const g of alive) lifetimes[g.lifetime]++;

  const openByThread = new Map<string, Ghost[]>();
  for (const g of open) {
    const list = openByThread.get(g.threadId);
    if (list) list.push(g);
    else openByThread.set(g.threadId, [g]);
  }
  let longestConversation: ArchiveStats['longestConversation'] = null;
  let conversations = 0;
  for (const [threadId, voices] of openByThread) {
    if (voices.length < 2) continue;
    conversations++;
    const times = voices.map((g) => g.createdAt).sort();
    const firstAt = times[0]!;
    const lastAt = times[times.length - 1]!;
    if (
      !longestConversation ||
      voices.length > longestConversation.voices ||
      (voices.length === longestConversation.voices && lastAt > longestConversation.lastAt)
    ) {
      const place = placeOf(voices[0]!);
      longestConversation = { threadId, placeId: place.id, placeName: place.name, voices: voices.length, firstAt, lastAt };
    }
  }

  let oldestOpen: ArchiveStats['oldestOpen'] = null;
  for (const g of open) {
    if (!oldestOpen || g.createdAt < oldestOpen.createdAt) {
      oldestOpen = { ghostId: g.id, placeId: g.placeId, placeName: placeOf(g).name, createdAt: g.createdAt };
    }
  }

  let nextUnseal: ArchiveStats['nextUnseal'] = null;
  for (const g of sealed) {
    const sealedUntil = g.sealedUntil!;
    if (!nextUnseal || sealedUntil < nextUnseal.sealedUntil) {
      nextUnseal = { ghostId: g.id, placeId: g.placeId, placeName: placeOf(g).name, sealedUntil };
    }
  }

  const fadingLimit = now.getTime() + FADING_WINDOW_MS;
  const fadingSoon = open
    .filter((g) => g.expiresAt !== null && Date.parse(g.expiresAt) <= fadingLimit)
    .sort((a, b) => Date.parse(a.expiresAt!) - Date.parse(b.expiresAt!))
    .map((g) => ({ ghostId: g.id, placeId: g.placeId, placeName: placeOf(g).name, expiresAt: g.expiresAt! }));

  const timeline = existing
    .map(({ g, state }) => ({
      ghostId: g.id,
      placeId: g.placeId,
      mile: placeOf(g).mile,
      threadId: g.threadId,
      replyToId: g.replyToId,
      createdAt: g.createdAt,
      expiresAt: g.expiresAt,
      sealedUntil: g.sealedUntil,
      lifetime: g.lifetime,
      state,
      themes: g.themes,
      seeded: g.seeded,
    }))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  return {
    now: now.toISOString(),
    totals: {
      open: open.length,
      sealed: sealed.length,
      faded: existing.length - alive.length,
      places: new Set(alive.map((g) => g.placeId)).size,
      conversations,
      languages,
    },
    themes,
    lifetimes,
    longestConversation,
    oldestOpen,
    nextUnseal,
    fadingSoon,
    timeline,
    fragment: fragmentOfDay(db.ghosts, db.places, now),
  };
}
