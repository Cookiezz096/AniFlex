/**
 * jikan.js
 *
 * Legacy compatibility shim forwarding to Tenrai API v1 (src/api/tenrai.js)
 * following the discontinuation of the public api.jikan.moe service.
 */
export {
  fetchTopAnime,
  fetchTrendingTenrai,
  searchTenraiAnime as searchJikanAnime,
  fetchTenraiAnimeById as fetchJikanAnimeById,
  fetchTenraiEpisodes as fetchJikanEpisodes,
  fetchTenraiRecommendations,
  fetchTenraiGenres,
} from './tenrai.js';

export { default } from './tenrai.js';
