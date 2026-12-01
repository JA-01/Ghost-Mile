import type { LngLat, RouteInfo } from './types.ts';

export const METERS_PER_MILE = 1609.344;
const R = 6_371_008.8;
const RAD = Math.PI / 180;

type RouteLike = Pick<RouteInfo, 'coordinates' | 'cumMiles'>;

export function haversineM(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function cumulativeMiles(coordinates: LngLat[]): number[] {
  const out = [0];
  let sum = 0;
  for (let i = 1; i < coordinates.length; i++) {
    sum += haversineM(coordinates[i - 1]!, coordinates[i]!) / METERS_PER_MILE;
    out.push(sum);
  }
  return out;
}

/** Index i of the segment [i, i+1] containing mile (already clamped). */
function segmentAt(cum: number[], mile: number): number {
  let lo = 0;
  let hi = cum.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid]! <= mile) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}

export function pointAtMile(route: RouteLike, mile: number): LngLat {
  const { coordinates: c, cumMiles: cum } = route;
  if (c.length === 1) return [c[0]![0], c[0]![1]];
  const m = Math.min(Math.max(mile, 0), cum[cum.length - 1]!);
  const i = segmentAt(cum, m);
  const a = c[i]!;
  const b = c[i + 1]!;
  const len = cum[i + 1]! - cum[i]!;
  const t = len > 0 ? (m - cum[i]!) / len : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function bearingAtMile(route: RouteLike, mile: number): number {
  const { coordinates: c, cumMiles: cum } = route;
  const m = Math.min(Math.max(mile, 0), cum[cum.length - 1]!);
  const i = segmentAt(cum, m);
  const a = c[i]!;
  const b = c[i + 1]!;
  const lat1 = a[1] * RAD;
  const lat2 = b[1] * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) / RAD) + 360) % 360;
}

export function snapToRoute(route: RouteLike, p: LngLat): { mile: number; distanceM: number } {
  const { coordinates: c, cumMiles: cum } = route;
  let best = { mile: 0, distanceM: Infinity };
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[i]!;
    const b = c[i + 1]!;
    const k = Math.cos(((a[1] + b[1]) / 2) * RAD) * RAD * R;
    const bx = (b[0] - a[0]) * k;
    const by = (b[1] - a[1]) * RAD * R;
    const px = (p[0] - a[0]) * k;
    const py = (p[1] - a[1]) * RAD * R;
    const len2 = bx * bx + by * by;
    const t = len2 > 0 ? Math.min(1, Math.max(0, (px * bx + py * by) / len2)) : 0;
    const d = Math.hypot(px - t * bx, py - t * by);
    if (d < best.distanceM) best = { mile: cum[i]! + t * (cum[i + 1]! - cum[i]!), distanceM: d };
  }
  return best;
}
