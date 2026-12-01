import { describe, expect, it } from 'vitest';
import { cumulativeMiles, pointAtMile, snapToRoute } from './geo.ts';
import type { LngLat } from './types.ts';

const coordinates: LngLat[] = [[-113, 35], [-113, 35.01], [-113, 35.02]];
const route = { coordinates, cumMiles: cumulativeMiles(coordinates) };
const total = route.cumMiles[2]!;

describe('geo', () => {
  it('pointAtMile clamps and interpolates', () => {
    expect(pointAtMile(route, -5)).toEqual([-113, 35]);
    expect(pointAtMile(route, total + 5)).toEqual([-113, 35.02]);
    const mid = pointAtMile(route, total / 4);
    expect(mid[1]).toBeCloseTo(35.005, 6);
  });

  it('snapToRoute projects an offset point', () => {
    const { mile, distanceM } = snapToRoute(route, [-112.999, 35.015]);
    expect(mile).toBeCloseTo(total * 0.75, 3);
    expect(distanceM).toBeGreaterThan(85);
    expect(distanceM).toBeLessThan(95);
  });
});
