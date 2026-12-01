import { describe, expect, it } from 'vitest';
import { estimateDurationSec, expiresAtFor, ghostState, toView } from './rules.ts';
import type { Ghost } from './types.ts';

const now = new Date('2026-11-30T12:00:00.000Z');

describe('expiresAtFor', () => {
  it('is null for memory', () => {
    expect(expiresAtFor('2026-11-01T00:00:00.000Z', 'memory', null)).toBeNull();
  });
  it('starts a sealed lifetime at sealedUntil', () => {
    expect(expiresAtFor('2026-11-01T00:00:00.000Z', 'ephemeral', '2026-12-01T00:00:00.000Z'))
      .toBe('2026-12-02T00:00:00.000Z');
  });
});

describe('ghostState', () => {
  const g = { createdAt: '2026-11-29T12:00:00.000Z', expiresAt: '2026-11-30T12:00:00.000Z', sealedUntil: null };
  it('is null before createdAt', () => {
    expect(ghostState({ ...g, createdAt: '2026-12-01T00:00:00.000Z' }, now)).toBeNull();
  });
  it('is faded at exactly expiresAt', () => expect(ghostState(g, now)).toBe('faded'));
  it('is sealed before sealedUntil', () => {
    expect(ghostState({ ...g, expiresAt: null, sealedUntil: '2026-12-01T00:00:00.000Z' }, now)).toBe('sealed');
  });
  it('is open otherwise', () => expect(ghostState({ ...g, expiresAt: null }, now)).toBe('open'));
});

describe('toView', () => {
  it('withholds transcript and audioUrl when sealed', () => {
    const ghost: Ghost = {
      id: 'g_test', placeId: 'p', threadId: 'g_test', replyToId: null,
      createdAt: '2026-11-01T00:00:00.000Z', lifetime: 'memory', expiresAt: null,
      sealedUntil: '2027-01-01T00:00:00.000Z', themes: [], language: 'eng',
      transcript: 'secret', audioFile: 'g_test.mp3', durationSec: 3, seeded: false,
    };
    const v = toView(ghost, now);
    expect(v).toMatchObject({ state: 'sealed', transcript: null, audioUrl: null });
    expect(v).not.toHaveProperty('audioFile');
  });
});

describe('estimateDurationSec', () => {
  it('gives Japanese text without spaces a real reading time', () => {
    const ja = '初めてのアメリカです。子どもの頃、父が若い頃にここで撮った写真をよく見せてくれました。今、私はその写真の中に立っています。';
    expect(estimateDurationSec(ja)).toBeGreaterThanOrEqual(10);
  });
});
