/**
 * search.js
 *
 * AniDoc search and autocomplete suggestion endpoints.
 * Normalizes search results into the unified Anikai data structure.
 */
import aniDocClient from './client.js';
import { normalizeAniDocItem } from '../utils/animeNormalizer.js';

/**
 * Full-text catalog search across anime, animation, movies, and series.
 * subjectType: 0 = everything, 1 = movies, 2 = series
 */
export async function searchAnime({
  keyword,
  page = 1,
  perPage = 15,
  subjectType = 0,
  forceRefresh = false,
  signal,
} = {}) {
  const trimmed = String(keyword || '').trim();
  if (!trimmed) {
    return {
      items: [],
      pager: { hasMore: false, totalCount: 0, page: 1 },
    };
  }

  const data = await aniDocClient.post(
    'anime/search/',
    {
      keyword: trimmed,
      page,
      perPage,
      subjectType,
    },
    {
      forceRefresh,
      signal,
      cache: true,
      cacheTtlMs: 1000 * 60 * 5,
    }
  );

  const items = Array.isArray(data?.items)
    ? data.items.map((item) => normalizeAniDocItem(item)).filter(Boolean)
    : [];

  return {
    items,
    pager: {
      page,
      hasMore: Boolean(data?.pager?.hasMore),
      totalCount: Number(data?.pager?.totalCount ?? items.length),
    },
  };
}

/**
 * Autocomplete search suggestions for partial keywords (debounce ~300ms in UI).
 */
export async function getSearchSuggestions({ keyword, perPage = 8, signal } = {}) {
  const trimmed = String(keyword || '').trim();
  if (trimmed.length < 2) {
    return [];
  }

  const data = await aniDocClient.post(
    'anime/suggest/',
    {
      keyword: trimmed,
      perPage,
    },
    {
      signal,
      cache: true,
      cacheTtlMs: 1000 * 60 * 5,
    }
  );

  const items = Array.isArray(data?.items) ? data.items : [];
  return items.map((entry) => entry?.word).filter(Boolean);
}

export default {
  searchAnime,
  getSearchSuggestions,
};
