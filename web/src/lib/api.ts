import type {
  ApiErrorCode,
  ArchiveStats,
  GhostView,
  KeeperSession,
  NewGhostFields,
  PlaceDetail,
  PlaceSummary,
  RouteInfo,
} from '@ghostmile/shared';

/** GET /api/health. */
export interface HealthStatus {
  ok: boolean;
  voice: boolean;
  now: string;
}

const API_ERROR_CODES: Readonly<Record<ApiErrorCode, true>> = {
  bad_request: true,
  not_found: true,
  not_open: true,
  too_long: true,
  too_short: true,
  empty: true,
  off_road: true,
  upstream: true,
};

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && Object.hasOwn(API_ERROR_CODES, value);
}

function fallbackCode(status: number): ApiErrorCode {
  if (status === 404) return 'not_found';
  if (status === 409) return 'not_open';
  if (status === 400 || status === 413 || status === 422) return 'bad_request';
  return 'upstream';
}

function fallbackMessage(status: number): string {
  if (status === 404) return 'That place is not on this road.';
  if (status === 409) return 'That voice is not open.';
  if (status === 413) return 'That recording is too large.';
  if (status === 422) return 'That ghost could not be left here.';
  if (status === 502) return 'The Keeper is unavailable right now.';
  if (status >= 500) return 'Something went wrong on the road.';
  return 'That request could not be completed.';
}

/** An API failure with a message that is safe to show to the visitor. */
export class ApiRequestError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(message: string, code: ApiErrorCode, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
  }
}

interface RequestOptions {
  method?: string;
  body?: BodyInit;
  now?: string;
  signal?: AbortSignal;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

async function errorFromResponse(response: Response): Promise<ApiRequestError> {
  let message = fallbackMessage(response.status);
  let code = fallbackCode(response.status);

  try {
    const data: unknown = await response.json();
    if (typeof data === 'object' && data !== null) {
      if ('error' in data && typeof data.error === 'string' && data.error.trim() !== '') {
        message = data.error;
      }
      if ('code' in data && isApiErrorCode(data.code)) {
        code = data.code;
      }
    }
  } catch {
    // A non-JSON body (proxy page, empty response) gets the safe fallback.
  }

  return new ApiRequestError(message, code, response.status);
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  if (options.now !== undefined) {
    headers.set('X-Demo-Now', options.now);
  }

  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
    ...(options.body === undefined ? {} : { body: options.body }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  };

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiRequestError(
      'The road is unreachable. Check your connection and try again.',
      'upstream',
      0,
    );
  }

  if (!response.ok) {
    throw await errorFromResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

const AUDIO_EXTENSIONS: Readonly<Record<string, string>> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
};

function audioFilename(audio: Blob): string {
  const mime = audio.type.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  const known = AUDIO_EXTENSIONS[mime];
  if (known !== undefined) {
    return `ghost.${known}`;
  }

  const subtype = mime.startsWith('audio/') ? mime.slice('audio/'.length) : '';
  const extension = subtype.replace(/[^a-z0-9]/g, '');
  return `ghost.${extension === '' ? 'webm' : extension}`;
}

function ghostForm(fields: NewGhostFields, audio?: Blob): FormData {
  const form = new FormData();

  if (fields.placeId !== undefined) form.append('placeId', fields.placeId);
  if (fields.lat !== undefined) form.append('lat', String(fields.lat));
  if (fields.lng !== undefined) form.append('lng', String(fields.lng));
  if (fields.replyToId !== undefined) form.append('replyToId', fields.replyToId);
  form.append('lifetime', fields.lifetime);
  if (fields.sealedUntil !== undefined) form.append('sealedUntil', fields.sealedUntil);
  if (fields.themes !== undefined) form.append('themes', fields.themes);
  if (fields.text !== undefined) form.append('text', fields.text);
  if (audio !== undefined) form.append('audio', audio, audioFilename(audio));

  return form;
}

/** Typed client for Ghost Mile's HTTP API. All routes are relative to this origin. */
export const api = {
  health(now?: string, signal?: AbortSignal): Promise<HealthStatus> {
    return request<HealthStatus>('/api/health', { now, signal });
  },

  route(now?: string, signal?: AbortSignal): Promise<RouteInfo> {
    return request<RouteInfo>('/api/route', { now, signal });
  },

  places(now?: string, signal?: AbortSignal): Promise<PlaceSummary[]> {
    return request<PlaceSummary[]>('/api/places', { now, signal });
  },

  place(id: string, now?: string, signal?: AbortSignal): Promise<PlaceDetail> {
    return request<PlaceDetail>(`/api/places/${encodeURIComponent(id)}`, { now, signal });
  },

  stats(now?: string, signal?: AbortSignal): Promise<ArchiveStats> {
    return request<ArchiveStats>('/api/stats', { now, signal });
  },

  keeperSession(now?: string, signal?: AbortSignal): Promise<KeeperSession> {
    return request<KeeperSession>('/api/keeper/session', { method: 'POST', now, signal });
  },

  createGhost(
    fields: NewGhostFields,
    audio?: Blob,
    now?: string,
    signal?: AbortSignal,
  ): Promise<GhostView> {
    return request<GhostView>('/api/ghosts', {
      method: 'POST',
      body: ghostForm(fields, audio),
      now,
      signal,
    });
  },

  reset(now?: string, signal?: AbortSignal): Promise<void> {
    return request<void>('/api/demo/reset', { method: 'POST', now, signal });
  },
};
