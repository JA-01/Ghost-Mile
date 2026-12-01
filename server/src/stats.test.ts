import { describe, expect, it } from 'vitest';
import type { Ghost, Place } from '@ghostmile/shared';
import { computeStats } from './stats.ts';

const now = new Date('2026-11-30T12:00:00Z');
const place = (id: string, mile: number): Place => ({ id, name: id, mile, lat: 35, lng: -113, radiusM: 200 });
const ghost = (id: string, placeId: string, over: Partial<Ghost>): Ghost => ({
  id, placeId, threadId: id, replyToId: null, createdAt: '2026-01-01T00:00:00Z', lifetime: 'memory',
  expiresAt: null, sealedUntil: null, themes: [], language: 'eng', transcript: 'Hello there.',
  audioFile: null, durationSec: 3, seeded: true, ...over,
});

const ghosts = [
  ghost('root', 'a', {}),
  ghost('r1', 'a', { threadId: 'root', replyToId: 'root', createdAt: '2026-02-01T00:00:00Z' }),
  ghost('r2', 'a', { threadId: 'root', replyToId: 'r1', createdAt: '2026-11-29T12:00:00Z', lifetime: 'ephemeral', expiresAt: '2026-11-30T12:00:01Z' }),
  ghost('sealed', 'b', { createdAt: '2026-03-01T00:00:00Z', sealedUntil: '2027-06-01T00:00:00Z' }),
  ghost('faded', 'b', { createdAt: '2026-04-01T00:00:00Z', lifetime: 'ephemeral', expiresAt: '2026-04-02T00:00:00Z' }),
  ghost('future', 'b', { createdAt: '2026-12-01T00:00:00Z' }),
];

describe('computeStats', () => {
  it('summarizes the archive at now', () => {
    const s = computeStats({ version: 1, places: [place('a', 1), place('b', 2)], ghosts }, now);
    expect(s.totals).toMatchObject({ open: 3, sealed: 1, faded: 1, places: 2, conversations: 1 });
    expect(s.longestConversation?.voices).toBe(3);
    expect(s.nextUnseal?.ghostId).toBe('sealed');
    expect(s.fadingSoon.map((f) => f.ghostId)).toEqual(['r2']);
    expect(s.timeline.map((m) => m.ghostId)).not.toContain('future');
  });
});
