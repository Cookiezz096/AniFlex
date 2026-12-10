import { Readable } from 'node:stream';

const ANIMEDOC_UPSTREAM_ORIGIN = 'https://api.animedoc.cloud';
const UPSTREAM_TIMEOUT_MS = 15000;
const STREAM_TIMEOUT_MS = 30000;

/**
 * Explicit allowlist of official AnimeDoc API v2 routes, permitted HTTP methods,
 * and permitted query parameter names. Prevents arbitrary upstream proxy access.
 */
const ALLOWED_ROUTES = new Map([
  [
    'anime/home',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/home/',
      allowedQueryParams: new Set(),
    },
  ],
  [
    'anime/section',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/section/',
      allowedQueryParams: new Set(['id', 'sort', 'kind', 'genre', 'year', 'country', 'page', 'playable']),
    },
  ],
  [
    'anime/trending',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/trending/',
      allowedQueryParams: new Set(['page', 'perPage', 'playable']),
    },
  ],
  [
    'anime/browse',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/browse/',
      allowedQueryParams: new Set(['channelId', 'sort', 'genre', 'country', 'page', 'perPage', 'playable']),
    },
  ],
  [
    'anime/suggest',
    {
      methods: ['POST'],
      upstreamPath: '/api/v2/anime/suggest/',
      allowedQueryParams: new Set(),
    },
  ],
  [
    'anime/search',
    {
      methods: ['POST'],
      upstreamPath: '/api/v2/anime/search/',
      allowedQueryParams: new Set(),
    },
  ],
  [
    'anime/detail',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/detail/',
      allowedQueryParams: new Set(['detailPath']),
    },
  ],
  [
    'anime/media-sources',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/media-sources/',
      allowedQueryParams: new Set(['subjectId', 'detailPath', 'se', 'ep']),
    },
  ],
  [
    'anime/stream-file',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/stream-file/',
      allowedQueryParams: new Set(['video_url']),
      isStream: true,
    },
  ],
  [
    'anime/playable',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/playable/',
      allowedQueryParams: new Set(['kind', 'sort', 'country', 'page', 'perPage']),
    },
  ],
  [
    'anime/sample',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/anime/sample/',
      allowedQueryParams: new Set(),
    },
  ],
  [
    'account',
    {
      methods: ['GET'],
      upstreamPath: '/api/v2/account/',
      allowedQueryParams: new Set(),
    },
  ],
]);

/**
 * Validates and normalizes the requested endpoint path against traversal or URL injection.
 */
function resolveEndpointKey(req, parsedUrl) {
  let rawEndpoint = '';

  const queryEndpoint = req.query?.endpoint ?? parsedUrl.searchParams.get('endpoint');
  if (typeof queryEndpoint === 'string' && queryEndpoint.trim()) {
    rawEndpoint = queryEndpoint;
  } else if (Array.isArray(queryEndpoint) && queryEndpoint.length > 0) {
    rawEndpoint = queryEndpoint.join('/');
  } else {
    // Handles both Vercel/direct calls (/api/animedoc/anime/home/)
    // and Vite Connect middleware (where /api/animedoc prefix is stripped -> /anime/home/)
    rawEndpoint = parsedUrl.pathname.replace(/^\/api\/animedoc\/?/, '');
  }

  // Reject path traversal, encoded dots, backslashes, or protocol/host injection
  if (
    !rawEndpoint ||
    rawEndpoint.includes('..') ||
    rawEndpoint.includes('\\') ||
    /%2e/i.test(rawEndpoint) ||
    rawEndpoint.includes('://') ||
    rawEndpoint.includes('@') ||
    /[\r\n\0]/.test(rawEndpoint)
  ) {
    return null;
  }

  // Normalize leading/trailing slashes and reject duplicate slashes
  const normalized = rawEndpoint.replace(/^\/+|\/+$/g, '');
  if (!normalized || normalized.includes('//') || !/^[a-z0-9/-]+$/i.test(normalized)) {
    return null;
  }

  return ALLOWED_ROUTES.has(normalized) ? normalized : null;
}

/**
 * Checks whether a stream-file video_url parameter is a safe public HTTPS URL (prevents SSRF).
 */
function isValidPublicHttpsUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads JSON request body when not already parsed by Vercel runtime.
 */
async function readRequestBody(req) {
  if (req.body !== undefined && req.body !== null) {
    return typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    // Cap request body size at 64 KB
    if (chunks.reduce((acc, c) => acc + c.length, 0) > 64 * 1024) {
      throw new Error('Request body too large');
    }
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw || null;
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

const PLACEHOLDER_API_KEYS = new Set([
  'your_animedoc_api_key_here',
  'your_api_key_here',
  '<API_KEY>',
  'changeme',
]);

function getConfiguredApiKey() {
  const raw = typeof process.env.ANIMEDOC_API_KEY === 'string'
    ? process.env.ANIMEDOC_API_KEY.trim()
    : '';
  if (!raw || PLACEHOLDER_API_KEYS.has(raw)) {
    return null;
  }
  return raw;
}

export default async function handler(req, res) {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) {
    return sendJson(res, 500, {
      error: 'server_configuration_error',
      detail: 'ANIMEDOC_API_KEY is not configured on the server.',
    });
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const routeKey = resolveEndpointKey(req, parsedUrl);

  if (!routeKey) {
    return sendJson(res, 403, {
      error: 'forbidden_endpoint',
      detail: 'The requested AnimeDoc API endpoint is invalid or not permitted.',
    });
  }

  const routeConfig = ALLOWED_ROUTES.get(routeKey);
  const method = (req.method || 'GET').toUpperCase();

  if (!routeConfig.methods.includes(method)) {
    res.setHeader('Allow', routeConfig.methods.join(', '));
    return sendJson(res, 405, {
      error: 'method_not_allowed',
      detail: `Method ${method} is not allowed for this endpoint.`,
    });
  }

  // Forward only allowlisted query parameters
  const upstreamParams = new URLSearchParams();
  for (const [key, value] of parsedUrl.searchParams.entries()) {
    if (key === 'endpoint') continue;
    if (routeConfig.allowedQueryParams.has(key) && value !== '') {
      upstreamParams.set(key, value);
    }
  }

  if (routeConfig.isStream) {
    const videoUrl = upstreamParams.get('video_url');
    if (!videoUrl || !isValidPublicHttpsUrl(videoUrl)) {
      return sendJson(res, 400, {
        error: 'invalid_video_url',
        detail: 'A valid public HTTPS video_url query parameter is required.',
      });
    }
  }

  const queryString = upstreamParams.toString();
  const targetUrl = `${ANIMEDOC_UPSTREAM_ORIGIN}${routeConfig.upstreamPath}${queryString ? `?${queryString}` : ''}`;

  const upstreamHeaders = {
    'X-API-Key': apiKey,
    Accept: routeConfig.isStream ? '*/*' : 'application/json',
  };

  if (routeConfig.isStream && req.headers.range) {
    upstreamHeaders.Range = req.headers.range;
  }

  let bodyString = undefined;
  if (method === 'POST') {
    try {
      bodyString = await readRequestBody(req);
    } catch (err) {
      return sendJson(res, 400, {
        error: 'invalid_request_body',
        detail: err.message || 'Unable to parse request body.',
      });
    }

    if (bodyString) {
      try {
        // Ensure valid JSON before forwarding upstream
        JSON.parse(bodyString);
      } catch {
        return sendJson(res, 400, {
          error: 'invalid_json',
          detail: 'Request body must be valid JSON.',
        });
      }
      upstreamHeaders['Content-Type'] = 'application/json';
    }
  }

  const controller = new AbortController();
  const timeoutMs = routeConfig.isStream ? STREAM_TIMEOUT_MS : UPSTREAM_TIMEOUT_MS;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const upstreamRes = await fetch(targetUrl, {
      method,
      headers: upstreamHeaders,
      body: method === 'POST' ? bodyString : undefined,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // Forward safe metadata headers (never expose credentials)
    const passthroughHeaders = [
      'content-type',
      'content-length',
      'content-range',
      'accept-ranges',
      'retry-after',
      'x-ratelimit-limit',
      'x-ratelimit-remaining',
      'x-ratelimit-reset',
      'x-ratelimit-limit-minute',
      'x-ratelimit-remaining-minute',
      'x-animedoc-plan',
    ];

    res.statusCode = upstreamRes.status;
    for (const headerName of passthroughHeaders) {
      const value = upstreamRes.headers.get(headerName);
      if (value) {
        res.setHeader(headerName, value);
      }
    }

    if (routeConfig.isStream && upstreamRes.ok && upstreamRes.body) {
      const nodeStream = Readable.fromWeb(upstreamRes.body);
      const cleanup = () => {
        if (!nodeStream.destroyed) {
          nodeStream.destroy();
        }
      };
      res.on('close', cleanup);
      nodeStream.on('error', () => {
        if (!res.writableEnded) {
          res.end();
        }
      });
      nodeStream.pipe(res);
      return;
    }

    const contentType = upstreamRes.headers.get('content-type') || '';
    const text = await upstreamRes.text();

    if (!upstreamRes.ok && !contentType.includes('application/json')) {
      return sendJson(res, upstreamRes.status, {
        error: 'upstream_error',
        detail: `AnimeDoc upstream returned HTTP ${upstreamRes.status}.`,
      });
    }

    if (!contentType) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(text);
  } catch (error) {
    clearTimeout(timeoutId);
    if (error?.name === 'AbortError') {
      return sendJson(res, 504, {
        error: 'upstream_timeout',
        detail: 'AnimeDoc API request timed out.',
      });
    }
    return sendJson(res, 502, {
      error: 'upstream_network_error',
      detail: error?.message || 'Failed to reach AnimeDoc API.',
    });
  }
}
