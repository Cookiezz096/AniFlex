/**
 * catalog.js
 *
 * AniDoc catalog browsing, section feeds, trending, title details,
 * and account status endpoints.
 */
import aniDocClient from './client.js';
import { normalizeAniDocItem } from '../utils/animeNormalizer.js';

/**
 * Browses a content channel with optional genre, country, sort, and pagination.
 * channelId: 1 = movies, 2 = series, 1006 = animation
 * sort: 'Latest' | 'Hottest' | 'Rating'
 */
export async function browseCatalog({
  channelId = 2,
  sort = 'Latest',
  genre,
  country,
  page = 1,
  perPage = 24,
  playable,
  forceRefresh = false,
  signal,
} = {}) {
  const data = await aniDocClient.get(
    'anime/browse/',
    { channelId, sort, genre, country, page, perPage, playable },
    { forceRefresh, signal }
  );

  const items = Array.isArray(data?.items)
    ? data.items.map((item) => normalizeAniDocItem(item)).filter(Boolean)
    : [];

  return {
    items,
    pager: data?.pager || { page, hasMore: false },
  };
}

/**
 * Fetches a ready-made section page (anime, movies, series, asian, bollywood, nollywood)
 * or its filtered list when sort/kind/genre/year/page are passed.
 */
export async function getSection({
  id = 'anime',
  sort,
  kind,
  genre,
  year,
  country,
  page,
  playable,
  forceRefresh = false,
  signal,
} = {}) {
  const data = await aniDocClient.get(
    'anime/section/',
    { id, sort, kind, genre, year, country, page, playable },
    { forceRefresh, signal }
  );

  const featured = Array.isArray(data?.featured)
    ? data.featured.map((item) => normalizeAniDocItem(item)).filter(Boolean)
    : [];

  const rows = Array.isArray(data?.rows)
    ? data.rows.map((row) => ({
        id: row.id || row.title,
        title: row.title,
        query: row.query || null,
        movies: Array.isArray(row.items)
          ? row.items.map((item) => normalizeAniDocItem(item)).filter(Boolean)
          : [],
      }))
    : [];

  const items = Array.isArray(data?.items)
    ? data.items.map((item) => normalizeAniDocItem(item)).filter(Boolean)
    : [];

  const upcoming = Array.isArray(data?.upcoming)
    ? data.upcoming.map((item, idx) =>
        normalizeAniDocItem({
          ...item,
          subjectId: item.subjectId || `upcoming-${idx}`,
          detailPath: item.detailPath || null,
          releaseDate: item.aired || item.releaseDate,
        })
      )
    : [];

  return {
    id: data?.id || id,
    title: data?.title || '',
    tagline: data?.tagline || '',
    featured,
    filters: data?.filters || null,
    rows,
    items,
    upcoming,
    pager: data?.pager || null,
  };
}

/**
 * Fetches real-time trending titles across AniDoc (pages start at 0).
 */
export async function getTrendingCatalog({
  page = 0,
  perPage = 24,
  playable,
  forceRefresh = false,
  signal,
} = {}) {
  const data = await aniDocClient.get(
    'anime/trending/',
    { page, perPage, playable },
    { forceRefresh, signal }
  );

  const items = Array.isArray(data?.items)
    ? data.items.map((item) => normalizeAniDocItem(item)).filter(Boolean)
    : [];

  return {
    items,
    pager: data?.pager || { page, hasMore: false },
  };
}

/**
 * Fetches full title metadata, cast, dubs, and seasons/episode counts by detailPath.
 */
export async function getAnimeDetails(detailPath, { forceRefresh = false, signal } = {}) {
  if (!detailPath) {
    throw new Error('detailPath is required to fetch anime details');
  }

  const data = await aniDocClient.get(
    'anime/detail/',
    { detailPath },
    { forceRefresh, signal }
  );

  const normalized = data?.subject ? normalizeAniDocItem(data.subject, data) : null;

  return {
    anime: normalized,
    subject: data?.subject || null,
    stars: Array.isArray(data?.stars) ? data.stars : [],
    seasons: Array.isArray(data?.resource?.seasons) ? data.resource.seasons : [],
    dubs: Array.isArray(data?.subject?.dubs) ? data.subject.dubs : [],
  };
}

/**
 * Fetches a verified playable anime episode and movie sample (works on any API key).
 */
export async function getPlayableSample({ signal } = {}) {
  const data = await aniDocClient.get(
    'anime/sample/',
    {},
    { signal, cacheTtlMs: 1000 * 60 * 5 }
  );

  return {
    titles: Array.isArray(data?.titles) ? data.titles : [],
    verifiedAt: data?.verifiedAt || null,
  };
}

/**
 * Fetches titles checked to play right now (requires Starter/Pro/Business/Pass plan).
 */
export async function getPlayableTitles({
  kind = 'anime',
  sort = 'Hottest',
  country,
  page = 1,
  perPage = 24,
  signal,
} = {}) {
  const data = await aniDocClient.get(
    'anime/playable/',
    { kind, sort, country, page, perPage },
    { signal }
  );

  return {
    kind: data?.kind || kind,
    items: Array.isArray(data?.items)
      ? data.items.map((item) => normalizeAniDocItem(item)).filter(Boolean)
      : [],
    pager: data?.pager || { page, hasMore: false },
  };
}

/**
 * Returns plan, quota, and feature flags (does not count against daily quota).
 */
export async function getAccountInfo({ forceRefresh = false, signal } = {}) {
  return aniDocClient.get(
    'account/',
    {},
    {
      forceRefresh,
      signal,
      cacheTtlMs: 1000 * 60 * 5,
    }
  );
}

export default {
  browseCatalog,
  getSection,
  getTrendingCatalog,
  getAnimeDetails,
  getPlayableSample,
  getPlayableTitles,
  getAccountInfo,
};
