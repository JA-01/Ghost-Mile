import { describe, expect, it } from 'vitest';
import type { GhostState, GhostView, PlaceDetail, ThreadView } from '@ghostmile/shared';
import { buildArrivalQueue } from './arrivalQueue.ts';

function ghost(id: string, threadId: string, createdAt: string, state: GhostState = 'open'): GhostView {
  return {
    id, placeId: 'p', threadId, replyToId: null, createdAt, lifetime: 'memory', expiresAt: null,
    sealedUntil: null, themes: [], language: 'eng', durationSec: 5, seeded: true, state,
    transcript: state === 'open' ? id : null, audioUrl: null,
  };
}

function thread(ghosts: GhostView[]): ThreadView {
  return {
    id: ghosts[0]!.threadId, placeId: 'p', ghosts,
    openCount: ghosts.filter((g) => g.state === 'open').length, lastActivityAt: ghosts.at(-1)!.createdAt,
  };
}

describe('buildArrivalQueue', () => {
  it('plays the conversation in time order, then up to two unheard singles newest first', () => {
    const detail = {
      place: {} as PlaceDetail['place'],
      threads: [
        thread([ghost('s1', 's1', '2025-01-01T00:00:00Z')]),
        thread([
          ghost('c1', 'c1', '2024-01-01T00:00:00Z'),
          ghost('c2', 'c1', '2025-01-01T00:00:00Z', 'sealed'),
          ghost('c3', 'c1', '2025-06-01T00:00:00Z'),
          ghost('c4', 'c1', '2026-01-01T00:00:00Z'),
        ]),
        thread([ghost('s2', 's2', '2026-02-01T00:00:00Z')]),
        thread([ghost('s3', 's3', '2026-03-01T00:00:00Z')]),
        thread([ghost('s4', 's4', '2024-06-01T00:00:00Z')]),
      ],
    } satisfies PlaceDetail;

    const ids = buildArrivalQueue(detail, new Set(['s3', 'c1'])).map((g) => g.id);
    expect(ids).toEqual(['c1', 'c3', 'c4', 's2', 's1']);
  });
});
