/**
 * client.js
 *
 * Centralized AniDoc API HTTP client.
 * Routes all requests through the server-side proxy (/api/animedoc/*) so
 * ANIMEDOC_API_KEY never enters frontend JavaScript.
 * Handles query params, GET/POST requests, timeouts, network errors,
 * HTTP 429 rate limits, Retry-After backoff, and TTL caching.
 */

const PROXY_BASE_PATH = '/api/animedoc';
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_CACHE_TTL_MS = 1000 * 60 * 10; // 10 minutes (matches AniDoc Home cache)
const STORAGE_CACHE_PREFIX = 'anikai_animedoc_cache_v1:';

const memoryCache = new Map();
const inFlightRequests = new Map();

let lastRateLimitInfo = {
  plan: null,
  limit: null,
  remaining: null,
  reset: null,
  minuteLimit: null,
  minuteRemaining: null,
  updatedAt: null,
};

export class AniDocApiError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'AniDocApiError';
    this.status = options.status ?? 0;
    this.code = options.code ?? 'unknown_error';
    this.retryAfter = options.retryAfter ?? null;
    this.resetsAt = options.resetsAt ?? null;
    this.isRateLimited = options.status === 429;
    this.isDailyQuotaExceeded =
      options.code === 'daily_quota_exceeded' || options.window === 'day';
    this.isAuthError =
      options.status === 401 || options.code === 'server_configuration_error';
    this.isPlanRestricted = options.status === 403;
    this.isNotFound = options.status === 404;
    this.isTimeout = options.code === 'timeout';
    this.isNetworkError = options.code === 'network_error';
    this.upgradeUrl = options.upgradeUrl ?? null;
    this.details = options.details ?? null;
  }
}

export function getLastRateLimitInfo() {
  return { ...lastRateLimitInfo };
}

function updateRateLimitFromHeaders(headers) {
  if (!headers) return;
  const plan = headers.get('x-animedoc-plan');
  const limit = headers.get('x-ratelimit-limit');
  const remaining = headers.get('x-ratelimit-remaining');
  const reset = headers.get('x-ratelimit-reset');
  const minuteLimit = headers.get('x-ratelimit-limit-minute');
  const minuteRemaining = headers.get('x-ratelimit-remaining-minute');

  if (plan || limit || remaining || minuteRemaining) {
    lastRateLimitInfo = {
      plan: plan ?? lastRateLimitInfo.plan,
      limit: limit !== null ? Number(limit) : lastRateLimitInfo.limit,
      remaining: remaining !== null ? Number(remaining) : lastRateLimitInfo.remaining,
      reset: reset !== null ? Number(reset) : lastRateLimitInfo.reset,
      minuteLimit: minuteLimit !== null ? Number(minuteLimit) : lastRateLimitInfo.minuteLimit,
      minuteRemaining:
        minuteRemaining !== null ? Number(minuteRemaining) : lastRateLimitInfo.minuteRemaining,
      updatedAt: Date.now(),
    };
  }
}

function buildUrl(endpoint, params) {
  const cleanEndpoint = String(endpoint).replace(/^\/+/, '');
  const base = `${PROXY_BASE_PATH}/${cleanEndpoint}`;

  if (!params || typeof params !== 'object') {
    return base;
  }

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    searchParams.set(key, String(value));
  }

  const query = searchParams.toString();
  return query ? `${base}?${query}` : base;
}

function readCache(cacheKey, ttlMs) {
  if (!cacheKey || ttlMs <= 0) return null;
  const now = Date.now();

  const mem = memoryCache.get(cacheKey);
  if (mem && now - mem.timestamp < ttlMs) {
    return mem.data;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${STORAGE_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && now - parsed.timestamp < ttlMs) {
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
  if (!cacheKey) return;
  const entry = { timestamp: Date.now(), data };
  memoryCache.set(cacheKey, entry);

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${STORAGE_CACHE_PREFIX}${cacheKey}`, JSON.stringify(entry));
    }
  } catch {
    // Ignore quota errors
  }
}

function createAbortController(timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Request timeout'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function parseErrorPayload(response) {
  const text = await response.text().catch(() => '');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { detail: text };
  }
}

async function executeRequest({
  endpoint,
  method = 'GET',
  params,
  body,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal,
  retries = 1,
}) {
  const upperMethod = method.toUpperCase();
  const url = buildUrl(endpoint, params);

  let attempt = 0;
  while (true) {
    const abortCtx = createAbortController(timeoutMs, signal);

    try {
      const headers = {
        Accept: 'application/json',
      };
      if (upperMethod === 'POST') {
        headers['Content-Type'] = 'application/json';
      }

      const response = await fetch(url, {
        method: upperMethod,
        headers,
        body: upperMethod === 'POST' && body !== undefined ? JSON.stringify(body) : undefined,
        signal: abortCtx.signal,
      });

      abortCtx.cleanup();
      updateRateLimitFromHeaders(response.headers);

      if (!response.ok) {
        const errBody = await parseErrorPayload(response);
        const retryAfterHeader = response.headers.get('retry-after');
        const retryAfter =
          errBody.retry_after_seconds ??
          (retryAfterHeader ? Number(retryAfterHeader) : null);

        const apiErr = new AniDocApiError(
          errBody.detail || errBody.error || errBody.message || `AniDoc HTTP ${response.status}`,
          {
            status: response.status,
            code: errBody.error || `http_${response.status}`,
            retryAfter: Number.isFinite(retryAfter) ? retryAfter : null,
            resetsAt: errBody.resets_at ?? null,
            window: errBody.window,
            upgradeUrl: errBody.upgrade_url,
            details: errBody.details || errBody,
          }
        );

        // Retry only transient 502 or short per-minute 429s; never retry daily quota or auth errors
        const canRetryRateLimit =
          apiErr.isRateLimited &&
          !apiErr.isDailyQuotaExceeded &&
          apiErr.retryAfter !== null &&
          apiErr.retryAfter <= 4;

        if (attempt < retries && (response.status === 502 || canRetryRateLimit)) {
          attempt += 1;
          const waitMs = canRetryRateLimit ? apiErr.retryAfter * 1000 : 600 * attempt;
          await sleep(waitMs);
          continue;
        }

        throw apiErr;
      }

      const payload = await response.json();
      if (payload && typeof payload.code === 'number' && payload.code !== 0) {
        throw new AniDocApiError(payload.message || 'AniDoc returned non-zero status code', {
          status: response.status,
          code: `api_code_${payload.code}`,
          details: payload,
        });
      }

      // Most v2 endpoints wrap data in { code, message, data }, while /account/ returns fields directly
      return payload?.data !== undefined ? payload.data : payload;
    } catch (err) {
      abortCtx.cleanup();

      if (err instanceof AniDocApiError) {
        throw err;
      }

      if (err?.name === 'AbortError') {
        if (abortCtx.didTimeout()) {
          throw new AniDocApiError('AniDoc API request timed out.', {
            status: 504,
            code: 'timeout',
          });
        }
        throw err;
      }

      if (attempt < retries) {
        attempt += 1;
        await sleep(400 * attempt);
        continue;
      }

      throw new AniDocApiError(err?.message || 'Network error while contacting AniDoc API.', {
        status: 0,
        code: 'network_error',
      });
    }
  }
}

function raceWithAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(signal.reason || new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason || new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

/**
 * Centralized AniDoc client interface.
 */
export const aniDocClient = {
  async request(options) {
    const method = (options.method || 'GET').toUpperCase();
    const ttlMs =
      options.cache === false
        ? 0
        : options.cacheTtlMs ?? (method === 'GET' ? DEFAULT_CACHE_TTL_MS : 0);

    const cacheKey =
      ttlMs > 0
        ? method === 'GET'
          ? `${method}:${buildUrl(options.endpoint, options.params)}`
          : `${method}:${buildUrl(options.endpoint, options.params)}:${JSON.stringify(options.body || {})}`
        : null;

    if (cacheKey && !options.forceRefresh) {
      const cached = readCache(cacheKey, ttlMs);
      if (cached !== null) {
        return cached;
      }
    }

    const dedupeKey =
      method === 'GET'
        ? `${method}:${buildUrl(options.endpoint, options.params)}`
        : `${method}:${buildUrl(options.endpoint, options.params)}:${JSON.stringify(options.body || {})}`;

    if (!options.forceRefresh && inFlightRequests.has(dedupeKey)) {
      const existing = inFlightRequests.get(dedupeKey);
      existing.subscribers += 1;
      try {
        return await raceWithAbort(existing.promise, options.signal);
      } finally {
        existing.subscribers -= 1;
        if (existing.subscribers <= 0) {
          setTimeout(() => {
            if (existing.subscribers <= 0) {
              existing.controller.abort();
            }
          }, 0);
        }
      }
    }

    const sharedController = new AbortController();
    const entry = {
      controller: sharedController,
      subscribers: 1,
      promise: null,
    };

    entry.promise = Promise.resolve()
      .then(() => {
        if (entry.subscribers <= 0) {
          throw new DOMException('Aborted', 'AbortError');
        }
        return executeRequest({
          ...options,
          signal: sharedController.signal,
        });
      })
      .then((data) => {
        if (cacheKey) {
          writeCache(cacheKey, data);
        }
        return data;
      })
      .finally(() => {
        inFlightRequests.delete(dedupeKey);
      });

    inFlightRequests.set(dedupeKey, entry);

    try {
      return await raceWithAbort(entry.promise, options.signal);
    } finally {
      entry.subscribers -= 1;
      if (entry.subscribers <= 0) {
        setTimeout(() => {
          if (entry.subscribers <= 0) {
            sharedController.abort();
          }
        }, 0);
      }
    }
  },

  get(endpoint, params = {}, options = {}) {
    return this.request({
      ...options,
      method: 'GET',
      endpoint,
      params,
    });
  },

  post(endpoint, body = {}, options = {}) {
    return this.request({
      ...options,
      method: 'POST',
      endpoint,
      body,
      cache: options.cache ?? false,
    });
  },

  buildProxyUrl(endpoint, params = {}) {
    return buildUrl(endpoint, params);
  },

  clearCache() {
    memoryCache.clear();
    try {
      if (typeof localStorage !== 'undefined') {
        for (let i = localStorage.length - 1; i >= 0; i -= 1) {
          const k = localStorage.key(i);
          if (k && k.startsWith(STORAGE_CACHE_PREFIX)) {
            localStorage.removeItem(k);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
  },
};

export default aniDocClient;
