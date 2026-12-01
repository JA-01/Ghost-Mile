export type Lifetime = 'ephemeral' | 'echo' | 'memory';

export const LIFETIME_MS: Record<Lifetime, number | null> = {
  ephemeral: 24 * 60 * 60 * 1000,
  echo: 30 * 24 * 60 * 60 * 1000,
  memory: null,
};

/** UI labels for lifetimes. */
export const LIFETIME_LABEL: Record<Lifetime, string> = {
  ephemeral: 'A day',
  echo: 'A month',
  memory: 'Stays',
};

export const THEMES = [
  'leaving', 'home', 'love', 'loss', 'family', 'strange',
  'warning', 'advice', 'gratitude', 'beginnings', 'regret', 'solitude',
] as const;
export type Theme = (typeof THEMES)[number];

/** open: playable. sealed: exists, content withheld. faded: expired, tombstone only. */
export type GhostState = 'open' | 'sealed' | 'faded';

export type LngLat = [lng: number, lat: number];

export interface Place {
  id: string;                 // slug: "peach-springs", "mile-50"
  name: string;               // "Peach Springs", "Mile 50"
  mile: number;               // distance along the route from its start, 1 decimal
  lat: number;
  lng: number;
  radiusM: number;
}

/** Stored record in server/data/db.json. Never sent to the browser as-is. */
export interface Ghost {
  id: string;                 // "g_" + 8 chars of [a-z0-9]; seeds use readable ids
  placeId: string;
  threadId: string;           // id of the thread's root; a root has threadId === id
  replyToId: string | null;   // the voice this one answers; same thread
  createdAt: string;          // ISO 8601, UTC
  lifetime: Lifetime;
  expiresAt: string | null;   // (sealedUntil ?? createdAt) + LIFETIME_MS[lifetime]; null for memory
  sealedUntil: string | null; // time capsule: content withheld until this instant
  themes: Theme[];            // 0 to 2
  language: string;           // ISO 639-3 as Scribe returns it: "eng", "jpn"
  transcript: string;
  audioFile: string | null;   // file name in server/data/audio; null = typed ghost or seed audio not generated
  durationSec: number;        // audio length, or estimateDurationSec(transcript) when there is no audio
  seeded: boolean;
}

/** A ghost as the API returns it, evaluated at the request's "now". */
export interface GhostView {
  id: string;
  placeId: string;
  threadId: string;
  replyToId: string | null;
  createdAt: string;
  lifetime: Lifetime;
  expiresAt: string | null;
  sealedUntil: string | null;
  themes: Theme[];
  language: string;
  durationSec: number;
  seeded: boolean;
  state: GhostState;
  transcript: string | null;  // null unless state === 'open'
  audioUrl: string | null;    // "/audio/<file>" when open and audio exists
}

export interface ThreadView {
  id: string;                 // root ghost id
  placeId: string;
  ghosts: GhostView[];        // createdAt ascending; faded members kept as tombstones
  openCount: number;
  lastActivityAt: string;     // newest createdAt among open and sealed members
}

export interface PlaceSummary extends Place {
  counts: { open: number; sealed: number; faded: number };
  themes: Theme[];            // top 3 by count among open + sealed, ties by THEMES order
  lastActivityAt: string | null;
}

export interface PlaceDetail {
  place: PlaceSummary;
  threads: ThreadView[];      // openCount desc, then lastActivityAt desc
}

export interface RouteInfo {
  id: string;                 // "route-66-az"
  name: string;               // "Route 66, Seligman to Kingman"
  lengthMiles: number;
  coordinates: LngLat[];
  cumMiles: number[];         // same length as coordinates; cumMiles[0] === 0
}

/** Multipart fields of POST /api/ghosts. Exactly one of `text` or the `audio` file part. */
export interface NewGhostFields {
  placeId?: string;           // an existing place
  lat?: number;               // current position when there is no placeId; snapped, never stored
  lng?: number;
  replyToId?: string;         // when set, place and thread come from this ghost
  lifetime: Lifetime;
  sealedUntil?: string;       // ISO; must be after now
  themes?: string;            // comma-separated Theme values, at most 2
  text?: string;              // typed ghost, 3 to 600 chars
}

export interface KeeperSession {
  mode: 'text' | 'voice';
  signedUrl?: string;         // text mode, websocket
  conversationToken?: string; // voice mode, WebRTC
}

export interface TimelineMark {
  ghostId: string;
  placeId: string;
  mile: number;
  threadId: string;
  replyToId: string | null;
  createdAt: string;
  expiresAt: string | null;
  sealedUntil: string | null;
  lifetime: Lifetime;
  state: GhostState;
  themes: Theme[];
  seeded: boolean;
}

export interface ArchiveStats {
  now: string;
  totals: {
    open: number;
    sealed: number;
    faded: number;
    places: number;            // places with at least one open or sealed ghost
    conversations: number;     // threads with 2 or more open voices
    languages: string[];       // ISO 639-3 of open ghosts, most frequent first
  };
  themes: { theme: Theme; count: number }[];   // open + sealed, count desc, zero counts omitted
  lifetimes: Record<Lifetime, number>;         // open + sealed
  longestConversation: {
    threadId: string; placeId: string; placeName: string;
    voices: number; firstAt: string; lastAt: string;
  } | null;
  oldestOpen: { ghostId: string; placeId: string; placeName: string; createdAt: string } | null;
  nextUnseal: { ghostId: string; placeId: string; placeName: string; sealedUntil: string } | null;
  fadingSoon: { ghostId: string; placeId: string; placeName: string; expiresAt: string }[]; // open, expires within 72 h, soonest first
  timeline: TimelineMark[];                    // every ghost that exists at now, faded included
  fragment: {
    ghostId: string; placeId: string; placeName: string; mile: number;
    createdAt: string; text: string;
  } | null;
}

export type ApiErrorCode =
  | 'bad_request' | 'not_found' | 'not_open' | 'too_long' | 'too_short'
  | 'empty' | 'off_road' | 'upstream';

export interface ApiError {
  error: string;              // human sentence, safe to show
  code: ApiErrorCode;
}
