/**
 * Home.js
 *
 * AniDoc Home Feed endpoint (/api/v2/anime/home/ via /api/animedoc/anime/home/).
 * Fetches featured banners and curated catalog rows and normalizes them into the
 * Anikai frontend model.
 */
import aniDocClient from './client.js';
import { normalizeAniDocItem } from '../utils/animeNormalizer.js';

export async function getHomeFeed({ forceRefresh = false, signal } = {}) {
  const data = await aniDocClient.get(
    'anime/home/',
    {},
    { forceRefresh, signal, cacheTtlMs: 1000 * 60 * 10 }
  );

  const banners = Array.isArray(data?.banners)
    ? data.banners.map((item) => normalizeAniDocItem(item)).filter(Boolean)
    : [];

  const rows = Array.isArray(data?.rows)
    ? data.rows
        .map((row) => ({
          id: row.id || row.title,
          title: row.title || 'AniDoc Collection',
          browse: row.browse || null,
          movies: Array.isArray(row.items)
            ? row.items.map((item) => normalizeAniDocItem(item)).filter(Boolean)
            : [],
        }))
        .filter((row) => row.movies.length > 0)
    : [];

  return {
    banners,
    rows,
    raw: data,
  };
}

export default {
  getHomeFeed,
};
