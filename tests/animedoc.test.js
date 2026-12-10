import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';

import animedocHandler from '../api/animedoc.js';
import aniDocClient from '../src/api/client.js';
import {
  AnimeDocPipelineError,
  extractAnimeMetadata,
  searchAnimeDocAnime,
  getAnimeDocDetails,
  getAnimeDocSources,
  normalizeMediaSources,
  resolveAndFetchAnimeDocStream,
  clearResolvedAnimeDocCache,
} from '../src/services/animedoc.js';

function createMockReq({ method = 'GET', url = '/', headers = {}, body = null } = {}) {
  const chunks = body ? [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))] : [];
  const req = Readable.from(chunks);
  req.method = method;
  req.url = url;
  req.headers = headers;
  req.query = undefined;
  return req;
}

function createMockRes() {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.bodyChunks = [];
  res.writableEnded = false;
  res.setHeader = (k, v) => {
    res.headers[k.toLowerCase()] = v;
  };
  res.getHeader = (k) => res.headers[k.toLowerCase()];
  res.write = (chunk) => {
    res.bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    return true;
  };
  res.end = (chunk) => {
    if (chunk !== undefined) res.write(chunk);
    res.writableEnded = true;
    res.emit('finish');
  };
  res.text = () => Buffer.concat(res.bodyChunks).toString('utf8');
  res.json = () => JSON.parse(res.text());
  return res;
}

function makeJsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

test('proxy rejects missing or placeholder ANIMEDOC_API_KEY without exposing secrets', async () => {
  const prevKey = process.env.ANIMEDOC_API_KEY;
  try {
    delete process.env.ANIMEDOC_API_KEY;
    const req1 = createMockReq({ url: '/anime/home/' });
    const res1 = createMockRes();
    await animedocHandler(req1, res1);
    assert.equal(res1.statusCode, 500);
    assert.equal(res1.json().error, 'server_configuration_error');

    process.env.ANIMEDOC_API_KEY = 'your_animedoc_api_key_here';
    const req2 = createMockReq({ url: '/anime/home/' });
    const res2 = createMockRes();
    await animedocHandler(req2, res2);
    assert.equal(res2.statusCode, 500);
    assert.equal(res2.json().error, 'server_configuration_error');
  } finally {
    if (prevKey !== undefined) process.env.ANIMEDOC_API_KEY = prevKey;
    else delete process.env.ANIMEDOC_API_KEY;
  }
});

test('proxy enforces endpoint allowlist, SSRF guard, and injects X-API-Key server-side only', async () => {
  const prevKey = process.env.ANIMEDOC_API_KEY;
  const origFetch = globalThis.fetch;
  const capturedCalls = [];

  process.env.ANIMEDOC_API_KEY = 'test_secret_key_never_expose';
  globalThis.fetch = async (url, init) => {
    capturedCalls.push({ url: String(url), init });
    return makeJsonResponse({ code: 0, message: 'ok', data: { items: [] } }, 200, {
      'x-animedoc-plan': 'starter',
      'x-ratelimit-remaining': '2999',
    });
  };

  try {
    // Forbidden path traversal
    const badReq = createMockReq({ url: '/../../secret' });
    const badRes = createMockRes();
    await animedocHandler(badReq, badRes);
    assert.equal(badRes.statusCode, 403);

    // SSRF blocked on stream-file
    const ssrfReq = createMockReq({
      url: '/anime/stream-file/?video_url=' + encodeURIComponent('https://127.0.0.1/video.mp4'),
    });
    const ssrfRes = createMockRes();
    await animedocHandler(ssrfReq, ssrfRes);
    assert.equal(ssrfRes.statusCode, 400);

    // Valid media-sources request including se=0&ep=0
    const msReq = createMockReq({
      method: 'GET',
      url: '/anime/media-sources/?subjectId=123&detailPath=your-name-abc&se=0&ep=0&injected=evil',
    });
    const msRes = createMockRes();
    await animedocHandler(msReq, msRes);
    assert.equal(msRes.statusCode, 200);
    assert.equal(capturedCalls.length, 1);

    const sentUrl = new URL(capturedCalls[0].url);
    assert.equal(sentUrl.origin, 'https://api.animedoc.cloud');
    assert.equal(sentUrl.pathname, '/api/v2/anime/media-sources/');
    assert.equal(sentUrl.searchParams.get('subjectId'), '123');
    assert.equal(sentUrl.searchParams.get('detailPath'), 'your-name-abc');
    assert.equal(sentUrl.searchParams.get('se'), '0');
    assert.equal(sentUrl.searchParams.get('ep'), '0');
    assert.equal(sentUrl.searchParams.get('injected'), null);
    assert.equal(capturedCalls[0].init.headers['X-API-Key'], 'test_secret_key_never_expose');

    const serializedHeaders = JSON.stringify(msRes.headers);
    const serializedBody = msRes.text();
    assert.equal(serializedHeaders.includes('test_secret_key_never_expose'), false);
    assert.equal(serializedBody.includes('test_secret_key_never_expose'), false);
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey !== undefined) process.env.ANIMEDOC_API_KEY = prevKey;
    else delete process.env.ANIMEDOC_API_KEY;
  }
});

test('searchAnimeDocAnime tries English -> Romaji -> Synonyms and rejects live-action entries', async () => {
  const origFetch = globalThis.fetch;
  aniDocClient.clearCache();
  clearResolvedAnimeDocCache();

  const searchKeywords = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/api/animedoc/anime/search/')) {
      const body = JSON.parse(init.body);
      searchKeywords.push(body.keyword);

      if (body.keyword === 'Frieren: Beyond Journey\'s End') {
        // Return unrelated live-action item only to test rejection + fallback
        return makeJsonResponse({
          code: 0,
          message: 'ok',
          data: {
            items: [
              {
                subjectId: '999',
                subjectType: 1,
                title: 'Beyond Journey\'s End',
                genre: 'Drama,Documentary',
                countryName: 'United States',
                releaseDate: '2020-01-01',
                detailPath: 'beyond-journeys-end-live',
                hasResource: true,
              },
            ],
          },
        });
      }

      if (body.keyword === 'Sousou no Frieren') {
        return makeJsonResponse({
          code: 0,
          message: 'ok',
          data: {
            items: [
              {
                subjectId: '777111',
                subjectType: 2,
                title: 'Sousou no Frieren',
                genre: 'Anime,Adventure,Fantasy',
                countryName: 'Japan',
                releaseDate: '2023-09-29',
                detailPath: 'sousou-no-frieren-xyz',
                hasResource: true,
              },
            ],
          },
        });
      }
    }
    return makeJsonResponse({ code: 0, message: 'ok', data: { items: [] } });
  };

  try {
    const anime = {
      anilistId: 154587,
      title: "Frieren: Beyond Journey's End",
      rawEnglishTitle: "Frieren: Beyond Journey's End",
      rawRomajiTitle: 'Sousou no Frieren',
      synonyms: ['Frieren at the Funeral'],
      format: 'TV',
      year: 2023,
    };

    const meta = extractAnimeMetadata(anime);
    assert.equal(meta.searchQueries[0], "Frieren: Beyond Journey's End");
    assert.equal(meta.searchQueries[1], 'Sousou no Frieren');

    const match = await searchAnimeDocAnime(anime);
    assert.deepEqual(searchKeywords, ["Frieren: Beyond Journey's End", 'Sousou no Frieren']);
    assert.equal(match.subjectId, '777111');
    assert.equal(match.detailPath, 'sousou-no-frieren-xyz');
    assert.equal(match.isMovie, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('searchAnimeDocAnime throws ambiguous_match instead of guessing between close non-exact ties', async () => {
  const origFetch = globalThis.fetch;
  aniDocClient.clearCache();
  clearResolvedAnimeDocCache();

  globalThis.fetch = async (url) => {
    if (String(url).includes('/api/animedoc/anime/search/')) {
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          items: [
            {
              subjectId: '101',
              subjectType: 2,
              title: 'Shadow Chronicles Alpha',
              genre: 'Anime,Action',
              releaseDate: '2022-04-01',
              detailPath: 'shadow-chronicles-alpha',
              hasResource: true,
            },
            {
              subjectId: '102',
              subjectType: 2,
              title: 'Shadow Chronicles Omega',
              genre: 'Anime,Action',
              releaseDate: '2022-04-01',
              detailPath: 'shadow-chronicles-omega',
              hasResource: true,
            },
          ],
        },
      });
    }
    return makeJsonResponse({ code: 0, message: 'ok', data: {} });
  };

  try {
    await assert.rejects(
      () =>
        searchAnimeDocAnime({
          anilistId: 88888,
          title: 'Shadow Chronicles',
          format: 'TV',
          year: 2022,
        }),
      (err) => err instanceof AnimeDocPipelineError && err.code === 'ambiguous_match' && err.stage === 'search'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('getAnimeDocSources normalizes MP4, HLS .m3u8, captions, and handles SUB/DUB & episode switching', async () => {
  const origFetch = globalThis.fetch;
  aniDocClient.clearCache();
  clearResolvedAnimeDocCache();

  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    calls.push({ url: u, method: init?.method || 'GET' });

    if (u.includes('/api/animedoc/anime/search/')) {
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          items: [
            {
              subjectId: '3325889774849773352',
              subjectType: 2,
              title: 'Naruto',
              genre: 'Animation,Action,Adventure',
              releaseDate: '2002-10-03',
              detailPath: 'naruto-2D7JgAQBGX3',
              hasResource: true,
            },
          ],
        },
      });
    }

    if (u.includes('/api/animedoc/anime/detail/') && u.includes('naruto-2D7JgAQBGX3')) {
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          subject: {
            subjectId: '3325889774849773352',
            subjectType: 2,
            title: 'Naruto',
            detailPath: 'naruto-2D7JgAQBGX3',
            dubs: [
              { lanName: 'Japanese', lanCode: 'ja', original: true, detailPath: 'naruto-2D7JgAQBGX3' },
              { lanName: 'English', lanCode: 'en', original: false, detailPath: 'naruto-english-xyz' },
            ],
          },
          stars: [],
          resource: { seasons: [{ se: 1, maxEp: 220 }] },
        },
      });
    }

    if (u.includes('/api/animedoc/anime/detail/') && u.includes('naruto-english-xyz')) {
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          subject: {
            subjectId: '999999',
            subjectType: 2,
            title: 'Naruto [English]',
            detailPath: 'naruto-english-xyz',
            dubs: [
              { lanName: 'Japanese', lanCode: 'ja', original: true, detailPath: 'naruto-2D7JgAQBGX3' },
              { lanName: 'English', lanCode: 'en', original: false, detailPath: 'naruto-english-xyz' },
            ],
          },
          stars: [],
          resource: { seasons: [{ se: 1, maxEp: 220 }] },
        },
      });
    }

    if (u.includes('/api/animedoc/account/')) {
      return makeJsonResponse({
        plan: { id: 'starter' },
        features: { streamProxy: true },
      });
    }

    if (u.includes('/api/animedoc/anime/media-sources/')) {
      const parsed = new URL(u, 'http://localhost');
      const subjectId = parsed.searchParams.get('subjectId');
      const ep = parsed.searchParams.get('ep');
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          playable: true,
          hasResource: true,
          resolved: { se: 1, ep: Number(ep) },
          downloads: [
            { id: 'vip', url: 'https://cdn.example/vip.mp4', resolution: 1080, vipLocked: true },
            { id: 'hls', url: `https://cdn.example/${subjectId}/ep${ep}/master.m3u8`, resolution: 1080, vipLocked: false },
            { id: 'mp4', url: `https://cdn.example/${subjectId}/ep${ep}/720.mp4`, resolution: 720, codecName: 'h264', vipLocked: false },
          ],
          captions: [
            { id: 'c1', lan: 'en', lanName: 'English', url: 'https://cdn.example/en.srt' },
          ],
        },
      });
    }

    return makeJsonResponse({}, 404);
  };

  try {
    // Episode 1 SUB
    const ep1 = await resolveAndFetchAnimeDocStream({
      anime: { anilistId: 20, title: 'Naruto', format: 'TV', year: 2002 },
      ep: 1,
      language: 'sub',
    });

    assert.equal(ep1.playable, true);
    assert.equal(ep1.dubAvailable, true);
    assert.equal(ep1.sources.length, 2); // vipLocked skipped
    assert.equal(ep1.sources[0].format, 'hls');
    assert.equal(ep1.sources[0].url, 'https://cdn.example/3325889774849773352/ep1/master.m3u8');
    assert.equal(ep1.sources[1].format, 'mp4');
    assert.ok(ep1.sources[1].url.startsWith('/api/animedoc/anime/stream-file/?video_url='));
    assert.equal(ep1.captions.length, 1);

    // Episode 2 SUB reusing resolvedEntry (no second search or detail fetch)
    const beforeEp2Calls = calls.length;
    const ep2 = await resolveAndFetchAnimeDocStream({
      anime: { anilistId: 20, title: 'Naruto', format: 'TV', year: 2002 },
      resolvedEntry: ep1.resolvedEntry,
      se: 1,
      ep: 2,
      language: 'sub',
    });

    const ep2Calls = calls.slice(beforeEp2Calls);
    assert.equal(ep2Calls.some((c) => c.url.includes('/anime/search/')), false);
    assert.equal(ep2Calls.some((c) => c.url.includes('/anime/detail/')), false);
    assert.ok(ep2.sources[0].url.includes('/ep2/master.m3u8'));

    // Episode 2 DUB switches to English dub subjectId/detailPath
    const ep2Dub = await resolveAndFetchAnimeDocStream({
      anime: { anilistId: 20, title: 'Naruto', format: 'TV', year: 2002 },
      resolvedEntry: ep1.resolvedEntry,
      se: 1,
      ep: 2,
      language: 'dub',
    });
    assert.equal(ep2Dub.subjectId, '999999');
    assert.equal(ep2Dub.detailPath, 'naruto-english-xyz');
    assert.ok(ep2Dub.sources[0].url.includes('/999999/ep2/'));
    assert.equal(ep2Dub.sources[0].type, 'dub');

    // Verify unavailable DUB throws explicit error rather than fabricating sources
    await assert.rejects(
      () =>
        getAnimeDocSources(
          {
            subjectId: '555',
            detailPath: 'sub-only-anime',
            title: 'Sub Only Anime',
            seasons: [{ se: 1, maxEp: 12 }],
            dubs: [],
          },
          1,
          'DUB'
        ),
      (err) =>
        err instanceof AnimeDocPipelineError &&
        err.code === 'audio_mode_unavailable' &&
        err.availableModes.includes('SUB')
    );

    // Direct normalizeMediaSources verification
    const normalized = normalizeMediaSources(
      {
        playable: true,
        downloads: [{ id: 'a', url: 'https://cdn.example/video.mp4', resolution: 480 }],
      },
      { streamProxyEnabled: false, audioMode: 'SUB' }
    );
    assert.equal(normalized.sources[0].url, 'https://cdn.example/video.mp4');
    assert.equal(normalized.sources[0].proxyUrl, null);
    assert.equal(normalized.sources[0].quality, '480p');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('error classification maps 401 and 429 cleanly without hiding real cause', async () => {
  const origFetch = globalThis.fetch;
  aniDocClient.clearCache();
  clearResolvedAnimeDocCache();

  globalThis.fetch = async () =>
    makeJsonResponse(
      { error: 'daily_quota_exceeded', detail: 'Daily limit of 20 requests reached.', window: 'day' },
      429
    );

  try {
    await assert.rejects(
      () => searchAnimeDocAnime({ title: 'Naruto', anilistId: 999001 }),
      (err) =>
        err instanceof AnimeDocPipelineError &&
        err.code === 'rate_limited' &&
        err.title === 'API Rate Limit Reached' &&
        err.stage === 'search'
    );

    globalThis.fetch = async () =>
      makeJsonResponse({ detail: 'Invalid API key' }, 401);

    await assert.rejects(
      () => getAnimeDocDetails('naruto-2D7JgAQBGX3', { forceRefresh: true }),
      (err) =>
        err instanceof AnimeDocPipelineError &&
        err.code === 'auth_failed' &&
        err.title === 'API Authentication Failed' &&
        err.stage === 'detail'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('movie se=0 ep=0, multi-season parent hint, and stage-aware retry work cleanly', async () => {
  const origFetch = globalThis.fetch;
  aniDocClient.clearCache();
  clearResolvedAnimeDocCache();

  const recordedUrls = [];
  let detailCalls = 0;

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    recordedUrls.push(u);

    if (u.includes('/api/animedoc/anime/search/')) {
      const body = JSON.parse(init.body);
      if (body.keyword.includes('Your Name')) {
        return makeJsonResponse({
          code: 0,
          message: 'ok',
          data: {
            items: [
              {
                subjectId: 'movie-100',
                subjectType: 1,
                title: 'Your Name',
                genre: 'Animation,Romance,Drama',
                releaseDate: '2016-08-26',
                detailPath: 'your-name-movie',
                hasResource: true,
              },
            ],
          },
        });
      }
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          items: [
            {
              subjectId: 'jjk-200',
              subjectType: 2,
              title: 'Jujutsu Kaisen',
              genre: 'Anime,Action',
              releaseDate: '2020-10-03',
              detailPath: 'jujutsu-kaisen-main',
              hasResource: true,
            },
          ],
        },
      });
    }

    if (u.includes('/api/animedoc/anime/detail/') && u.includes('your-name-movie')) {
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          subject: {
            subjectId: 'movie-100',
            subjectType: 1,
            title: 'Your Name',
            detailPath: 'your-name-movie',
            dubs: [],
          },
          resource: { seasons: [{ se: 0, maxEp: 0 }] },
        },
      });
    }

    if (u.includes('/api/animedoc/anime/detail/') && u.includes('jujutsu-kaisen-main')) {
      detailCalls += 1;
      if (detailCalls <= 2) {
        return makeJsonResponse({ detail: 'Upstream error' }, 502);
      }
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          subject: {
            subjectId: 'jjk-200',
            subjectType: 2,
            title: 'Jujutsu Kaisen',
            detailPath: 'jujutsu-kaisen-main',
            dubs: [],
          },
          resource: {
            seasons: [
              { se: 1, maxEp: 24 },
              { se: 2, maxEp: 23 },
            ],
          },
        },
      });
    }

    if (u.includes('/api/animedoc/account/')) {
      return makeJsonResponse({ plan: { id: 'free' }, features: { streamProxy: false } });
    }

    if (u.includes('/api/animedoc/anime/media-sources/')) {
      const parsed = new URL(u, 'http://localhost');
      return makeJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          playable: true,
          hasResource: true,
          resolved: {
            se: Number(parsed.searchParams.get('se')),
            ep: Number(parsed.searchParams.get('ep')),
          },
          downloads: [
            { id: '1', url: 'https://cdn.example/stream.mp4', resolution: 1080, vipLocked: false },
          ],
          captions: [],
        },
      });
    }

    return makeJsonResponse({}, 404);
  };

  try {
    // 1. Movie forces se=0&ep=0
    const movieRes = await resolveAndFetchAnimeDocStream({
      anime: { anilistId: 21519, title: 'Your Name', format: 'MOVIE', year: 2016 },
      ep: 1,
    });
    assert.equal(movieRes.isMovie, true);
    assert.equal(movieRes.resolved.se, 0);
    assert.equal(movieRes.resolved.ep, 0);

    // 2. Detail failure surfaces stage: 'detail', and Retry repeats ONLY detail without re-searching
    const jjkAnime = {
      anilistId: 145064,
      title: 'Jujutsu Kaisen Season 2',
      format: 'TV',
      year: 2023,
    };
    const jjkMatch = await searchAnimeDocAnime(jjkAnime);
    assert.equal(jjkMatch.requestedSeasonHint, 2);

    await assert.rejects(
      () =>
        resolveAndFetchAnimeDocStream({
          anime: jjkAnime,
          resolvedEntry: jjkMatch,
          ep: 1,
        }),
      (err) => err instanceof AnimeDocPipelineError && err.stage === 'detail'
    );

    const searchCountBeforeRetry = recordedUrls.filter((u) => u.includes('/anime/search/')).length;
    const retryRes = await resolveAndFetchAnimeDocStream({
      anime: jjkAnime,
      resolvedEntry: jjkMatch,
      ep: 1,
      forceRefresh: true,
      failedStage: 'detail',
    });
    const searchCountAfterRetry = recordedUrls.filter((u) => u.includes('/anime/search/')).length;
    assert.equal(searchCountAfterRetry, searchCountBeforeRetry);
    assert.equal(retryRes.resolved.se, 2);
    assert.equal(retryRes.resolved.ep, 1);
    assert.equal(retryRes.sources[0].url, 'https://cdn.example/stream.mp4');
  } finally {
    globalThis.fetch = origFetch;
  }
});
