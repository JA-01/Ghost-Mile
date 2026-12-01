import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import type { LngLat, PlaceSummary, RouteInfo } from '@ghostmile/shared';

import './RouteMap.css';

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

interface PlaceMarker {
  marker: Marker;
  button: HTMLButtonElement;
  count: HTMLSpanElement;
  name: HTMLSpanElement;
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
      attributionControl: { compact: true },
    });
    const markers = markersRef.current;
    instance.on('load', () => {
      const accent = tokenColor('--color-accent');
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
        const count = document.createElement('span');
        count.className = 'gm-map-place__count';
        ring.append(count);
        const name = document.createElement('span');
        name.className = 'gm-map-place__name';
        name.setAttribute('aria-hidden', 'true');
        button.append(glow, ring, name);
        const id = p.id;
        button.addEventListener('click', () => onSelectRef.current?.(id));
        m = { marker: new Marker({ element: button }).setLngLat([p.lng, p.lat]).addTo(map), button, count, name };
        markers.set(p.id, m);
      }
      m.marker.setLngLat([p.lng, p.lat]);
      m.button.setAttribute('aria-label', placeLabel(p));
      m.button.style.setProperty('--gm-place-size', `${18 + Math.min(p.counts.open, 8) * 2}px`);
      m.button.classList.toggle('is-sealed', p.counts.sealed > 0);
      m.button.classList.toggle('is-empty', p.counts.open === 0);
      m.count.textContent = p.counts.open > 0 ? String(p.counts.open) : '';
      m.name.textContent = p.name;
    }
  }, [map, places]);

  // Selection highlight.
  useEffect(() => {
    for (const [id, m] of markersRef.current) {
      const selected = id === selectedPlaceId;
      m.button.classList.toggle('is-selected', selected);
      m.button.setAttribute('aria-pressed', String(selected));
    }
  }, [selectedPlaceId, places, map]);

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
      return;
    }
    if (carRef.current === null) {
      const el = document.createElement('div');
      el.className = 'gm-map-car';
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML =
        '<svg viewBox="0 0 24 24" width="24" height="24" focusable="false"><path d="M12 2 L20 21 L12 16 L4 21 Z" /></svg>';
      carRef.current = new Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' })
        .setLngLat(car.position)
        .addTo(map);
    }
    carRef.current.setLngLat(car.position).setRotation(car.bearing);
  }, [map, car]);

  // Follow the car, a few times per second at most.
  useEffect(() => {
    if (map === null || !followCar || car === null) return;
    const t = performance.now();
    if (t - lastFollowRef.current < FOLLOW_INTERVAL_MS) return;
    lastFollowRef.current = t;
    if (reducedMotion()) map.jumpTo({ center: car.position });
    else map.easeTo({ center: car.position, duration: FOLLOW_INTERVAL_MS, easing: (x) => x });
  }, [map, followCar, car]);

  return (
    <div className={className ? `gm-map ${className}` : 'gm-map'}>
      <div ref={containerRef} className="gm-map__canvas" />
    </div>
  );
}
