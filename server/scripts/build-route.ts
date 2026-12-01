import { writeFile } from 'node:fs/promises';
import { cumulativeMiles, pointAtMile, snapToRoute } from '@ghostmile/shared';
import type { LngLat, Place, RouteInfo } from '@ghostmile/shared';
import { PLACES_FILE, ROUTE_FILE } from '../src/paths.ts';

const OSRM_URL =
  'https://router.project-osrm.org/route/v1/driving/-112.8776,35.3256;-113.2290,35.5281;-113.4253,35.5291;-113.7254,35.3699;-114.0530,35.1889?overview=full&geometries=geojson';

type PlaceDef = { id: string; name: string; radiusM: number } & ({ lat: number; lng: number } | { mile: number });

const PLACES: PlaceDef[] = [
  { id: 'seligman', name: 'Seligman', lat: 35.3256, lng: -112.8776, radiusM: 1200 },
  { id: 'caverns', name: 'Grand Canyon Caverns', lat: 35.5281, lng: -113.229, radiusM: 700 },
  { id: 'peach-springs', name: 'Peach Springs', lat: 35.5291, lng: -113.4253, radiusM: 1200 },
  { id: 'mile-50', name: 'Mile 50', mile: 50, radiusM: 800 },
  { id: 'hackberry', name: 'Hackberry', lat: 35.3699, lng: -113.7254, radiusM: 700 },
  { id: 'kingman', name: 'Kingman', lat: 35.1889, lng: -114.053, radiusM: 1500 },
];

const round = (n: number, d: number) => Number(n.toFixed(d));

const res = await fetch(OSRM_URL);
if (!res.ok) throw new Error(`OSRM request failed: ${res.status} ${res.statusText}`);
const body = (await res.json()) as { routes: { geometry: { coordinates: LngLat[] } }[] };
const raw = body.routes[0]?.geometry.coordinates;
if (!raw) throw new Error('OSRM returned no route');

const coordinates = raw.map(([lng, lat]) => [round(lng, 6), round(lat, 6)] as LngLat);
const cumMiles = cumulativeMiles(coordinates).map((m) => round(m, 4));
const lengthMiles = round(cumMiles[cumMiles.length - 1] ?? 0, 2);
if (lengthMiles < 80 || lengthMiles > 95) {
  throw new Error(`Route length ${lengthMiles} mi is outside 80-95 mi; OSRM likely routed off AZ-66`);
}

const route: RouteInfo = { id: 'route-66-az', name: 'Route 66, Seligman to Kingman', lengthMiles, coordinates, cumMiles };
await writeFile(ROUTE_FILE, JSON.stringify(route));
console.log(`route: ${lengthMiles} mi, ${coordinates.length} points`);

const places: Place[] = PLACES.map((def) => {
  let mile: number;
  let snapM = 0;
  if ('mile' in def) {
    mile = def.mile;
  } else {
    const snap = snapToRoute(route, [def.lng, def.lat]);
    if (snap.distanceM > 400) {
      throw new Error(`${def.name} is ${Math.round(snap.distanceM)} m off the route (max 400 m)`);
    }
    mile = round(snap.mile, 1);
    snapM = snap.distanceM;
  }
  const [lng, lat] = pointAtMile(route, mile);
  console.log(`${def.name}: mile ${mile}, snap ${Math.round(snapM)} m`);
  return { id: def.id, name: def.name, mile, lat: round(lat, 6), lng: round(lng, 6), radiusM: def.radiusM };
}).sort((a, b) => a.mile - b.mile);

await writeFile(PLACES_FILE, JSON.stringify(places, null, 2) + '\n');
