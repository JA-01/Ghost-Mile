import { join } from 'node:path';

export const SERVER_DIR = join(import.meta.dirname, '..');
export const REPO_DIR = join(SERVER_DIR, '..');
export const SEED_DIR = join(SERVER_DIR, 'seed');
export const SEED_AUDIO_DIR = join(SEED_DIR, 'audio');
/** { [ghostId]: seconds } for the mp3s in SEED_AUDIO_DIR, written by seed:audio. */
export const SEED_DURATIONS_FILE = join(SEED_AUDIO_DIR, 'durations.json');
export const ROUTE_FILE = join(SEED_DIR, 'route.json');
export const PLACES_FILE = join(SEED_DIR, 'places.json');
export const GHOSTS_FILE = join(SEED_DIR, 'ghosts.json');
export const DATA_DIR = join(SERVER_DIR, 'data');
export const AUDIO_DIR = join(DATA_DIR, 'audio');
export const DB_FILE = join(DATA_DIR, 'db.json');
export const ARRIVAL_SFX_FILE = join(REPO_DIR, 'web', 'public', 'sfx', 'arrival.mp3');
