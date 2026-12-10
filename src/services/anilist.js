import axios from 'axios';
import { sanitizeText } from '../utils/animeNormalizer.js';

/**
 * anilist.js
 * AniList GraphQL API client and data service.
 * Handles GraphQL fetch requests to AniList API, caching, rate-limit resilience,
 * and structural normalization.
 */

const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';
const STORAGE_CACHE_KEY = 'seanime_anilist_trending_v1';
const STORAGE_FILTER_PREFIX = 'anikai_anilist_filter_v1:';
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes cache duration

const ANILIST_URL = 'https://graphql.anilist.co';

export const anilistService = {
  fetchAnime: async (query, variables = {}) => {
    try {
      const response = await axios.post(ANILIST_URL, {
        query,
        variables,
      });
      return response.data?.data?.Page?.media || [];
    } catch (error) {
      console.error('AniList API Error:', error);
      return [];
    }
  },
};

// In-memory cache
let inMemoryCache = null;
let inMemoryCacheTime = 0;
const filterMemoryCache = new Map();

export const fallbackBackdrops = [
  'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=1920&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=1920&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=1920&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=1920&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1920&auto=format&fit=crop&q=80',
];

/**
 * Sanitizes HTML tags and entities in anime descriptions
 */
export function sanitizeDescription(htmlText) {
  return sanitizeText(htmlText, 'No synopsis available for this anime title.');
}

/**
 * Maps raw AniList media object into normalized Anikai model
 */
export function normalizeAniListMedia(media, index = 0) {
  const english = media.title?.english;
  const romaji = media.title?.romaji;
  const userPreferred = media.title?.userPreferred;
  const native = media.title?.native;

  const displayTitle = english || romaji || userPreferred || 'Untitled Anime';

  const backdrop =
    media.bannerImage ||
    media.coverImage?.extraLarge ||
    fallbackBackdrops[index % fallbackBackdrops.length];

  const poster =
    media.coverImage?.extraLarge ||
    media.coverImage?.large ||
    backdrop;

  const episodes =
    media.episodes || (media.nextAiringEpisode ? media.nextAiringEpisode.episode - 1 : 12) || 12;
  const score = media.averageScore || 85;
  const ratingMatch = `${score}% Match`;
  const maturity = media.isAdult ? '18+' : score >= 80 ? 'TV-MA' : 'TV-14';
  const duration = media.format === 'MOVIE' ? 'Movie' : `${episodes} Ep`;
  const year = media.seasonYear || media.startDate?.year || null;
  const synonyms = Array.isArray(media.synonyms) ? media.synonyms.filter(Boolean) : [];
  const alternativeTitles = Array.from(
    new Set([english, romaji, userPreferred, ...synonyms].filter(Boolean))
  );

  return {
    id: media.id,
    idMal: media.idMal || null,
    mal_id: media.idMal || null,
    anilistId: media.id,
    subjectId: null,
    detailPath: null,
    title: displayTitle,
    englishTitle: english || displayTitle,
    romajiTitle: romaji || displayTitle,
    rawEnglishTitle: english || null,
    rawRomajiTitle: romaji || null,
    userPreferredTitle: userPreferred || displayTitle,
    nativeTitle: native || '',
    synonyms,
    alternativeTitles,
    backdrop,
    poster,
    coverImage: media.coverImage,
    images: poster
      ? { jpg: { image_url: poster, large_image_url: poster } }
      : undefined,
    bannerImage: media.bannerImage,
    rating: ratingMatch,
    score,
    malScore: null,
    rank: null,
    popularity: media.popularity || null,
    maturity,
    episodes: Number(episodes) || 12,
    duration,
    year,
    desc: sanitizeDescription(media.description),
    genres: media.genres || ['Anime', 'Action'],
    format: media.format || 'TV',
    status: media.status || 'FINISHED',
    nextAiringEpisode: media.nextAiringEpisode,
    trailer:
      media.trailer?.id && media.trailer?.site?.toLowerCase() === 'youtube'
        ? { youtube_id: media.trailer.id, site: 'youtube' }
        : null,
    sourceProvider: 'anilist',
    providers: ['anilist'],
  };
}

/**
 * Retrieves cached trending anime from memory or localStorage
 */
function getCachedTrending() {
  const now = Date.now();
  if (inMemoryCache && now - inMemoryCacheTime < CACHE_TTL_MS) {
    return inMemoryCache;
  }

  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (now - parsed.timestamp < CACHE_TTL_MS && Array.isArray(parsed.data) && parsed.data.length > 0) {
        inMemoryCache = parsed.data;
        inMemoryCacheTime = parsed.timestamp;
        return parsed.data;
      }
    }
  } catch (err) {
    console.warn('anilist.js: Error reading cache from localStorage', err);
  }
  return null;
}

/**
 * Persists trending anime to memory and localStorage
 */
function setCachedTrending(data) {
  const now = Date.now();
  inMemoryCache = data;
  inMemoryCacheTime = now;
  try {
    localStorage.setItem(
      STORAGE_CACHE_KEY,
      JSON.stringify({
        timestamp: now,
        data,
      })
    );
  } catch (err) {
    console.warn('anilist.js: Error writing cache to localStorage', err);
  }
}

const MEDIA_FIELDS = `
  id
  idMal
  title {
    english
    romaji
    userPreferred
    native
  }
  coverImage {
    extraLarge
    large
    medium
    color
  }
  bannerImage
  description
  episodes
  duration
  seasonYear
  startDate {
    year
  }
  synonyms
  genres
  averageScore
  popularity
  isAdult
  format
  status
  nextAiringEpisode {
    episode
    airingAt
  }
  trailer {
    id
    site
  }
`;

const TRENDING_ANIME_QUERY = `
  query GetTrendingAnime($perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(type: ANIME, sort: [TRENDING_DESC, POPULARITY_DESC]) {
        ${MEDIA_FIELDS}
      }
    }
  }
`;

const FILTERED_ANIME_QUERY = `
  query GetFilteredAnime(
    $page: Int
    $perPage: Int
    $format: MediaFormat
    $genre: String
    $search: String
    $status: MediaStatus
    $sort: [MediaSort]
  ) {
    Page(page: $page, perPage: $perPage) {
      pageInfo {
        currentPage
        hasNextPage
        lastPage
      }
      media(
        type: ANIME
        isAdult: false
        format: $format
        genre: $genre
        search: $search
        status: $status
        sort: $sort
      ) {
        ${MEDIA_FIELDS}
      }
    }
  }
`;

async function executeGraphQL(query, variables = {}, signal) {
  const response = await fetch(ANILIST_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query, variables }),
    signal,
  });

  if (response.status === 429) {
    const retryAfter = response.headers.get('retry-after') || '60';
    throw new Error(`AniList rate limit exceeded (HTTP 429). Retry after ${retryAfter}s.`);
  }

  if (!response.ok) {
    throw new Error(`AniList GraphQL request failed with HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
    throw new Error(payload.errors[0]?.message || 'AniList GraphQL returned an error');
  }

  return payload?.data;
}

/**
 * Executes GraphQL query against AniList API with caching and error resilience
 */
export async function fetchTrendingAnime({ perPage = 20, forceRefresh = false, signal } = {}) {
  if (!forceRefresh) {
    const cached = getCachedTrending();
    if (cached) {
      return cached;
    }
  }

  try {
    const data = await executeGraphQL(TRENDING_ANIME_QUERY, { perPage }, signal);
    const rawList = data?.Page?.media;

    if (!Array.isArray(rawList) || rawList.length === 0) {
      throw new Error('AniList returned empty media array');
    }

    const normalizedList = rawList.map((item, idx) => normalizeAniListMedia(item, idx));
    setCachedTrending(normalizedList);
    return normalizedList;
  } catch (err) {
    console.error('anilist.js: Failed to fetch from AniList API', err);

    if (inMemoryCache && inMemoryCache.length > 0) {
      return inMemoryCache;
    }
    throw err;
  }
}

/**
 * Queries AniList by format (TV, MOVIE), genre, status, search term, or sort order with caching.
 */
export async function fetchAniListCatalog({
  page = 1,
  perPage = 20,
  format,
  genre,
  search,
  status,
  sort = ['POPULARITY_DESC'],
  forceRefresh = false,
  signal,
} = {}) {
  const variables = {
    page,
    perPage,
    ...(format ? { format } : {}),
    ...(genre && genre !== 'All' ? { genre } : {}),
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    sort,
  };

  const cacheKey = JSON.stringify(variables);
  const now = Date.now();

  if (!forceRefresh) {
    const mem = filterMemoryCache.get(cacheKey);
    if (mem && now - mem.timestamp < CACHE_TTL_MS) {
      return mem.data;
    }
    try {
      const raw = localStorage.getItem(`${STORAGE_FILTER_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && now - parsed.timestamp < CACHE_TTL_MS) {
          filterMemoryCache.set(cacheKey, parsed);
          return parsed.data;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  const data = await executeGraphQL(FILTERED_ANIME_QUERY, variables, signal);
  const rawList = Array.isArray(data?.Page?.media) ? data.Page.media : [];
  const result = {
    items: rawList.map((item, idx) => normalizeAniListMedia(item, idx)),
    pageInfo: data?.Page?.pageInfo || { currentPage: page, hasNextPage: false },
  };

  const entry = { timestamp: now, data: result };
  filterMemoryCache.set(cacheKey, entry);
  try {
    localStorage.setItem(`${STORAGE_FILTER_PREFIX}${cacheKey}`, JSON.stringify(entry));
  } catch {
    // Ignore storage errors
  }

  return result;
}

/**
 * Splits anime into themed categories
 */
export function buildAnimeCategories(animeList) {
  if (!Array.isArray(animeList) || animeList.length === 0) return [];

  const trending = animeList.slice(0, 10);
  const topRated = [...animeList].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 10);
  const actionAdventure = animeList
    .filter((a) => a.genres?.some((g) => ['Action', 'Adventure', 'Sci-Fi'].includes(g)))
    .slice(0, 10);
  const fantasyDrama = animeList
    .filter((a) => a.genres?.some((g) => ['Fantasy', 'Drama', 'Mystery', 'Supernatural'].includes(g)))
    .slice(0, 10);

  return [
    {
      title: 'Trending on AniFlix',
      movies: trending.length > 0 ? trending : animeList.slice(0, 8),
    },
    {
      title: 'Top Rated Anime',
      movies: topRated.length > 0 ? topRated : animeList.slice(4, 12),
    },
    {
      title: 'Action & Sci-Fi Universe',
      movies: actionAdventure.length > 0 ? actionAdventure : animeList.slice(8, 16),
    },
    {
      title: 'Fantasy & Supernatural',
      movies: fantasyDrama.length > 0 ? fantasyDrama : animeList.slice(12, 20),
    },
  ];
}
