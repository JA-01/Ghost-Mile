import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LngLat, PlaceSummary, RouteInfo } from '@ghostmile/shared';

import './RouteMap.css';

setWorkerUrl(mapWorkerUrl);

export interface RouteMapProps {
  route: RouteInfo;
  places: PlaceSummary[];
  selectedPlaceId?: string | null;
  onSelectPlace?(placeId: string): void;
  car?: { position: LngLat; bearing: number } | null;
  arrivedPlaceId?: string | null;
  focusPlaceId?: string | null;
  followCar?: boolean;
  className?: string;
}

const STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const FOLLOW_INTERVAL_MS = 300;
const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const DEM_ATTRIBUTION = 'Terrain: Mapzen, AWS Open Data';
const TERRAIN_EXAGGERATION = 2.2;
const CHASE_PITCH = 66;
const CHASE_ZOOM = 11.6;

function demSource() {
  return {
    type: 'raster-dem' as const,
    tiles: [DEM_TILES],
    encoding: 'terrarium' as const,
    tileSize: 256,
    maxzoom: 14,
    attribution: DEM_ATTRIBUTION,
  };
}

/** Normalise to (-180, 180] so the chevron never spins the long way round. */
function screenAngle(deg: number): number {
  const a = ((deg % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** MapLibre cannot read CSS variables (or oklch): resolve a token to rgb via a 1x1 canvas. */
function tokenColor(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (ctx === null || value === '') return value;
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r ?? 0}, ${g ?? 0}, ${b ?? 0})`;
}

function routeFeature(route: RouteInfo) {
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: route.coordinates },
  };
}

function placeLabel(p: PlaceSummary): string {
  const parts = [p.name, `mile ${p.mile}`, `${p.counts.open} ${p.counts.open === 1 ? 'voice' : 'voices'}`];
  if (p.counts.sealed > 0) parts.push(`${p.counts.sealed} sealed`);
  return parts.join(', ');
}

function voicesLine(p: PlaceSummary): string {
  const open = `${p.counts.open} ${p.counts.open === 1 ? 'voice' : 'voices'}`;
  return p.counts.sealed > 0 ? `${open}, ${p.counts.sealed} sealed` : open;
}

/** Labels of places in the eastmost slice of the route sit left of the ring, so they stay on screen. */
const FLIP_FRACTION = 0.82;

interface PlaceMarker {
  marker: Marker;
  button: HTMLButtonElement;
  name: HTMLSpanElement;
  voices: HTMLSpanElement;
}

export function RouteMap({
  route,
  places,
  selectedPlaceId = null,
  onSelectPlace,
  car = null,
  arrivedPlaceId = null,
  focusPlaceId = null,
  followCar = false,
  className,
}: RouteMapProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [loaded, setLoaded] = useState(false);
  const markersRef = useRef(new Map<string, PlaceMarker>());
  const carRef = useRef<Marker | null>(null);
  const onSelectRef = useRef(onSelectPlace);
  onSelectRef.current = onSelectPlace;
  const placesRef = useRef(places);
  placesRef.current = places;
  const routeRef = useRef(route);
  routeRef.current = route;
  const lastFollowRef = useRef(0);
  const carArrowRef = useRef<HTMLSpanElement | null>(null);
  const carBearingRef = useRef(0);

  // Create the map once.
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const bounds = new LngLatBounds();
    for (const c of routeRef.current.coordinates) bounds.extend(c);
    const instance = new MapLibreMap({
      container,
      style: STYLE_URL,
      bounds,
      fitBoundsOptions: { padding: 48 },
      pitch: 55,
      maxPitch: 75,
      attributionControl: { compact: true },
    });
    const markers = markersRef.current;
    const syncArrow = () => {
      carArrowRef.current?.style.setProperty(
        '--gm-car-bearing',
        `${screenAngle(carBearingRef.current - instance.getBearing())}deg`,
      );
    };
    instance.on('rotate', syncArrow);
    instance.on('load', () => {
      const accent = tokenColor('--color-accent');
      // Terrain: if the DEM tiles fail, MapLibre logs tile errors and the map stays flat but usable.
      const firstSymbol = instance.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      instance.addSource('gm-dem', demSource());
      instance.addSource('gm-hillshade', demSource());
      instance.addLayer(
        {
          id: 'gm-hillshade',
          type: 'hillshade',
          source: 'gm-hillshade',
          paint: {
            'hillshade-exaggeration': 0.75,
            'hillshade-shadow-color': tokenColor('--color-paper'),
            'hillshade-highlight-color': tokenColor('--color-muted'),
            'hillshade-accent-color': tokenColor('--color-paper-3'),
          },
        },
        firstSymbol,
      );
      instance.setTerrain({ source: 'gm-dem', exaggeration: TERRAIN_EXAGGERATION });
      // Markers are placed at the elevation known on the last move; DEM tiles arriving later
      // raise the road under them without a move, so re-place them once the tiles land.
      let refreshQueued = false;
      const refreshMarkers = () => {
        if (refreshQueued) return;
        refreshQueued = true;
        requestAnimationFrame(() => {
          refreshQueued = false;
          for (const { marker } of markersRef.current.values()) marker.setLngLat(marker.getLngLat());
          const car = carRef.current;
          if (car) car.setLngLat(car.getLngLat());
        });
      };
      instance.on('sourcedata', (e) => {
        if (e.sourceId === 'gm-dem') refreshMarkers();
      });
      instance.on('idle', refreshMarkers);
      instance.setSky({
        'sky-color': tokenColor('--color-paper'),
        'horizon-color': tokenColor('--color-paper-3'),
        'fog-color': tokenColor('--color-paper-2'),
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.5,
        'fog-ground-blend': 0.6,
      });
      instance.addSource('gm-route', { type: 'geojson', data: routeFeature(routeRef.current) });
      instance.addLayer({
        id: 'gm-route-halo',
        type: 'line',
        source: 'gm-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': accent, 'line-width': 8, 'line-opacity': 0.25 },
      });
      instance.addLayer({
        id: 'gm-route-line',
        type: 'line',
        source: 'gm-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': accent, 'line-width': 3 },
      });
      setLoaded(true);
    });
    setMap(instance);
    return () => {
      for (const m of markers.values()) m.marker.remove();
      markers.clear();
      carRef.current?.remove();
      carRef.current = null;
      carArrowRef.current = null;
      instance.remove();
      setMap(null);
      setLoaded(false);
    };
  }, []);

  // Route data updates.
  useEffect(() => {
    if (map === null || !loaded) return;
    const source = map.getSource<GeoJSONSource>('gm-route');
    void source?.setData(routeFeature(route));
  }, [map, loaded, route]);

  // Place markers.
  useEffect(() => {
    if (map === null) return;
    const markers = markersRef.current;
    const ids = new Set(places.map((p) => p.id));
    for (const [id, m] of markers) {
      if (!ids.has(id)) {
        m.marker.remove();
        markers.delete(id);
      }
    }
    let west = Infinity;
    let east = -Infinity;
    for (const [lng] of route.coordinates) {
      if (lng < west) west = lng;
      if (lng > east) east = lng;
    }
    const flipAt = west + (east - west) * FLIP_FRACTION;
    for (const p of places) {
      let m = markers.get(p.id);
      if (m === undefined) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'gm-map-place';
        const glow = document.createElement('span');
        glow.className = 'gm-map-place__glow';
        glow.setAttribute('aria-hidden', 'true');
        glow.addEventListener('animationend', () => button.classList.remove('is-arrived'));
        const ring = document.createElement('span');
        ring.className = 'gm-map-place__ring';
        ring.setAttribute('aria-hidden', 'true');
        const dot = document.createElement('span');
        dot.className = 'gm-map-place__mark';
        ring.append(dot);
        const label = document.createElement('span');
        label.className = 'gm-map-place__label';
        label.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'gm-map-place__name';
        const voices = document.createElement('span');
        voices.className = 'gm-map-place__voices';
        label.append(name, voices);
        button.append(glow, ring, label);
        const id = p.id;
        button.addEventListener('click', () => onSelectRef.current?.(id));
        m = { marker: new Marker({ element: button }).setLngLat([p.lng, p.lat]).addTo(map), button, name, voices };
        markers.set(p.id, m);
      }
      m.marker.setLngLat([p.lng, p.lat]);
      m.button.setAttribute('aria-label', placeLabel(p));
      m.button.style.setProperty('--gm-place-size', `${p.counts.open === 0 ? 12 : 18 + Math.min(p.counts.open, 8) * 2}px`);
      m.button.classList.toggle('is-sealed', p.counts.sealed > 0);
      m.button.classList.toggle('is-empty', p.counts.open === 0);
      m.button.classList.toggle('is-flipped', east > west && p.lng > flipAt);
      m.name.textContent = p.name;
      m.voices.textContent = voicesLine(p);
    }
  }, [map, places, route]);

  // Selection highlight.
  useEffect(() => {
    for (const [id, m] of markersRef.current) {
      const selected = id === selectedPlaceId;
      m.button.classList.toggle('is-selected', selected);
      m.button.setAttribute('aria-pressed', String(selected));
    }
  }, [selectedPlaceId, places, map]);

  // The place the car is at keeps the accent ring.
  useEffect(() => {
    for (const [id, m] of markersRef.current) m.button.classList.toggle('is-here', id === arrivedPlaceId);
  }, [arrivedPlaceId, places, map]);

  // Arrival glow: one pulse.
  useEffect(() => {
    if (arrivedPlaceId === null) return;
    const m = markersRef.current.get(arrivedPlaceId);
    if (m === undefined) return;
    m.button.classList.remove('is-arrived');
    void m.button.offsetWidth;
    m.button.classList.add('is-arrived');
  }, [arrivedPlaceId]);

  // Fly to a focused place, once per change.
  const focusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (focusPlaceId === null) {
      focusedRef.current = null;
      return;
    }
    if (map === null || focusedRef.current === focusPlaceId) return;
    const place = places.find((p) => p.id === focusPlaceId);
    if (place === undefined) return;
    focusedRef.current = focusPlaceId;
    const camera = { center: [place.lng, place.lat] as LngLat, zoom: Math.max(map.getZoom(), 11) };
    if (reducedMotion()) map.jumpTo(camera);
    else map.flyTo({ ...camera, duration: 1600 });
  }, [map, focusPlaceId, places]);

  // Car marker.
  useEffect(() => {
    if (map === null) return;
    if (car === null) {
      carRef.current?.remove();
      carRef.current = null;
      carArrowRef.current = null;
      return;
    }
    if (carRef.current === null) {
      const el = document.createElement('div');
      el.className = 'gm-map-car';
      el.setAttribute('aria-hidden', 'true');
      const arrow = document.createElement('span');
      arrow.className = 'gm-map-car__arrow';
      arrow.innerHTML =
        '<svg viewBox="0 0 24 24" width="24" height="24" focusable="false"><path d="M12 2 L20 21 L12 16 L4 21 Z" /></svg>';
      const you = document.createElement('span');
      you.className = 'gm-map-car__label';
      you.textContent = 'You';
      el.append(arrow, you);
      carArrowRef.current = arrow;
      carRef.current = new Marker({ element: el }).setLngLat(car.position).addTo(map);
    }
    carRef.current.setLngLat(car.position);
    // Only the chevron turns; the "You" label stays upright.
    carBearingRef.current = car.bearing;
    carArrowRef.current?.style.setProperty('--gm-car-bearing', `${screenAngle(car.bearing - map.getBearing())}deg`);
  }, [map, car]);

  // Chase cam: sit behind the car, facing its heading, a few times per second at most.
  useEffect(() => {
    if (map === null || !followCar || car === null) return;
    const t = performance.now();
    if (t - lastFollowRef.current < FOLLOW_INTERVAL_MS) return;
    lastFollowRef.current = t;
    const camera = { center: car.position, bearing: car.bearing, pitch: CHASE_PITCH, zoom: CHASE_ZOOM };
    if (reducedMotion()) map.jumpTo(camera);
    else map.easeTo({ ...camera, duration: FOLLOW_INTERVAL_MS, easing: (x) => x });
  }, [map, followCar, car]);

  return (
    <div className={className ? `gm-map ${className}` : 'gm-map'}>
      <div ref={containerRef} className="gm-map__canvas" />
    </div>
  );
}
