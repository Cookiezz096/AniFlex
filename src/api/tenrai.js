/**
 * tenrai.js
 *
 * Tenrai API v1 (MyAnimeList catalogue) client and data service.
 * Replaces the discontinued Jikan public API (api.jikan.moe) using
 * https://api.tenrai.org/v1 (Jikan v4-compatible schema, CORS enabled, no auth required).
 *
 * Rate limits: 4 requests/sec, 120 requests/min per IP.
 * Includes request pacing, HTTP 429 Retry-After handling, AbortController timeouts,
 * in-flight deduplication, memory + localStorage caching, and stale-cache fallback.
 */
import {
  normalizeTenraiItem,
  normalizeTenraiRecommendation,
} from '../utils/animeNormalizer.js';

const BASE_URL = 'https://api.tenrai.org/v1';
const DEFAULT_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 1000 * 60 * 20; // 20 minutes
const MIN_REQUEST_INTERVAL_MS = 280; // Stay safely under Tenrai's 4 req/sec limit
const UNREACHABLE_COOLDOWN_MS = 1000 * 60 * 2;
const STORAGE_CACHE_PREFIX = 'anikai_tenrai_cache_v1:';

const memoryCache = new Map();
const inFlightRequests = new Map();

let queueTail = Promise.resolve();
let lastRequestTimestamp = 0;
let unreachableUntil = 0;
let lastUnreachableMessage = '';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueTenraiRequest(task) {
  const run = async () => {
    const elapsed = Date.now() - lastRequestTimestamp;
    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await sleep(MIN_REQUEST_INTERVAL_MS - elapsed);
    }
    lastRequestTimestamp = Date.now();
    return task();
  };

  const next = queueTail.then(run, run);
  queueTail = next.catch(() => {});
  return next;
}

function readCache(cacheKey, allowStale = false) {
  const now = Date.now();
  const mem = memoryCache.get(cacheKey);
  if (mem && (allowStale || now - mem.timestamp < CACHE_TTL_MS)) {
    return mem.data;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${STORAGE_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (allowStale || now - parsed.timestamp < CACHE_TTL_MS)) {
          memoryCache.set(cacheKey, parsed);
          return parsed.data;
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

function writeCache(cacheKey, data) {
  const entry = { timestamp: Date.now(), data };
  memoryCache.set(cacheKey, entry);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${STORAGE_CACHE_PREFIX}${cacheKey}`, JSON.stringify(entry));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function buildUrl(path, params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return `${BASE_URL}${path}${qs ? `?${qs}` : ''}`;
}

async function fetchWithRateLimit(url, { signal, timeoutMs = DEFAULT_TIMEOUT_MS, retries = 2 } = {}) {
  let attempt = 0;

  while (true) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error('Tenrai request timeout'));
    }, timeoutMs);

    const onAbort = () => controller.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        throw signal.reason || new DOMException('Aborted', 'AbortError');
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const response = await enqueueTenraiRequest(() =>
        fetch(url, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
      );

      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);

      // Clear unreachable cooldown on any HTTP response
      unreachableUntil = 0;

      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after')) || 1;
        if (attempt < retries) {
          attempt += 1;
          await sleep(Math.min(retryAfter, 5) * 1000 + attempt * 300);
          continue;
        }
        const err = new Error(`Tenrai API rate limited (HTTP 429). Retry after ${retryAfter}s.`);
        err.status = 429;
        err.retryAfter = retryAfter;
        throw err;
      }

      if (!response.ok) {
        let detail = `Tenrai request failed with status ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson?.message) detail = errJson.message;
        } catch {
          // Ignore non-JSON error bodies
        }
        const err = new Error(detail);
        err.status = response.status;
        throw err;
      }

      return await response.json();
    } catch (err) {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);

      if (err?.name === 'AbortError' && !timedOut) {
        throw err;
      }

      if (timedOut) {
        const timeoutErr = new Error('Tenrai API connection timed out.');
        timeoutErr.code = 'TIMEOUT';
        unreachableUntil = Date.now() + UNREACHABLE_COOLDOWN_MS;
        lastUnreachableMessage = timeoutErr.message;
        throw timeoutErr;
      }

      if (!err.status) {
        const netErr = new Error(err?.message || 'Tenrai API is unreachable.');
        netErr.code = 'NETWORK_ERROR';
        unreachableUntil = Date.now() + UNREACHABLE_COOLDOWN_MS;
        lastUnreachableMessage = netErr.message;
        throw netErr;
      }

      if (attempt < retries && err.status >= 500) {
        attempt += 1;
        await sleep(500 * attempt);
        continue;
      }

      throw err;
    }
  }
}

async function cachedGet(path, params = {}, { forceRefresh = false, signal } = {}) {
  const url = buildUrl(path, params);
  if (!forceRefresh) {
    const cached = readCache(url, false);
    if (cached !== null) {
      return cached;
    }
    if (Date.now() < unreachableUntil) {
      const stale = readCache(url, true);
      if (stale !== null) return stale;
      const err = new Error(lastUnreachableMessage || 'Tenrai API is temporarily unreachable.');
      err.code = 'UNREACHABLE_COOLDOWN';
      throw err;
    }
  }

  if (inFlightRequests.has(url) && !signal) {
    return inFlightRequests.get(url);
  }

  const promise = fetchWithRateLimit(url, { signal })
    .then((json) => {
      writeCache(url, json);
      return json;
    })
    .catch((err) => {
      const stale = readCache(url, true);
      if (stale !== null) {
        return stale;
      }
      throw err;
    })
    .finally(() => {
      inFlightRequests.delete(url);
    });

  if (!signal) {
    inFlightRequests.set(url, promise);
  }

  return promise;
}

/**
 * Fetches top anime rankings from Tenrai (/v1/top/anime).
 * Supports both positional `(limit, signal)` and options object `({ type, filter, genres, page, limit, sfw, signal })`.
 */
export async function fetchTopAnime(limitOrOptions = 24, signalArg) {
  const opts =
    typeof limitOrOptions === 'object' && limitOrOptions !== null
      ? limitOrOptions
      : { limit: limitOrOptions, signal: signalArg };

  const {
    type,
    filter,
    genres,
    page = 1,
    limit = 24,
    sfw = true,
    forceRefresh = false,
    signal,
  } = opts;

  const json = await cachedGet(
    '/top/anime',
    { type, filter, genres, page, limit: Math.min(Number(limit) || 24, 25), sfw },
    { forceRefresh, signal }
  );

  const list = Array.isArray(json?.data) ? json.data : [];
  return list.map(normalizeTenraiItem).filter(Boolean);
}

/**
 * Fetches currently trending anime from Tenrai (/v1/anime/trending).
 */
export async function fetchTrendingTenrai({
  type,
  genres,
  page = 1,
  limit = 20,
  sfw = true,
  forceRefresh = false,
  signal,
} = {}) {
  const json = await cachedGet(
    '/anime/trending',
    { type, genres, page, limit: Math.min(Number(limit) || 20, 25), sfw },
    { forceRefresh, signal }
  );

  const items = Array.isArray(json?.data) ? json.data.map(normalizeTenraiItem).filter(Boolean) : [];
  return {
    items,
    pagination: json?.pagination || {
      current_page: page,
      has_next_page: false,
      last_visible_page: page,
    },
  };
}

/**
 * Searches and filters the Tenrai anime catalog (/v1/anime) with pagination & genre filters.
 */
export async function searchTenraiAnime({
  q,
  type,
  status,
  genres,
  order_by = 'score',
  sort = 'desc',
  page = 1,
  limit = 24,
  sfw = true,
  forceRefresh = false,
  signal,
} = {}) {
  const json = await cachedGet(
    '/anime',
    {
      q: q ? String(q).trim() : undefined,
      type,
      status,
      genres,
      order_by,
      sort,
      page,
      limit: Math.min(Number(limit) || 24, 25),
      sfw,
    },
    { forceRefresh, signal }
  );

  const items = Array.isArray(json?.data) ? json.data.map(normalizeTenraiItem).filter(Boolean) : [];
  return {
    items,
    pagination: json?.pagination || {
      current_page: page,
      has_next_page: false,
      last_visible_page: page,
    },
  };
}

/**
 * Fetches full details for a single anime by MyAnimeList ID (/v1/anime/{id}/full).
 */
export async function fetchTenraiAnimeById(
  malId,
  { full = true, forceRefresh = false, signal } = {}
) {
  if (!malId) throw new Error('malId is required');
  const suffix = full ? '/full' : '';
  const json = await cachedGet(`/anime/${malId}${suffix}`, {}, { forceRefresh, signal });
  return json?.data ? normalizeTenraiItem(json.data) : null;
}

/**
 * Fetches paginated episode list for an anime (/v1/anime/{id}/episodes).
 */
export async function fetchTenraiEpisodes(
  malId,
  { page = 1, forceRefresh = false, signal } = {}
) {
  if (!malId) throw new Error('malId is required');
  const json = await cachedGet(`/anime/${malId}/episodes`, { page }, { forceRefresh, signal });
  return {
    episodes: Array.isArray(json?.data) ? json.data : [],
    pagination: json?.pagination || { current_page: page, has_next_page: false },
  };
}

/**
 * Fetches community anime recommendations for a given MAL ID (/v1/anime/{id}/recommendations).
 */
export async function fetchTenraiRecommendations(
  malId,
  { limit = 12, forceRefresh = false, signal } = {}
) {
  if (!malId) return [];
  const json = await cachedGet(
    `/anime/${malId}/recommendations`,
    { sfw: true },
    { forceRefresh, signal }
  );
  const raw = Array.isArray(json?.data) ? json.data : [];
  return raw
    .slice(0, limit)
    .map(normalizeTenraiRecommendation)
    .filter(Boolean);
}

/**
 * Fetches available anime genres from Tenrai (/v1/genres/anime).
 */
export async function fetchTenraiGenres({ forceRefresh = false, signal } = {}) {
  const json = await cachedGet('/genres/anime', { sfw: true }, { forceRefresh, signal });
  return Array.isArray(json?.data) ? json.data : [];
}

export default {
  fetchTopAnime,
  fetchTrendingTenrai,
  searchTenraiAnime,
  fetchTenraiAnimeById,
  fetchTenraiEpisodes,
  fetchTenraiRecommendations,
  fetchTenraiGenres,
};
