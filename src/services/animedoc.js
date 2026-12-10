/**
 * animedoc.js
 *
 * Complete AnimeDoc API v2 search-to-stream pipeline service.
 * Handles:
 *  - Metadata extraction from AniList / Tenrai (Jikan-compatible) records
 *  - Multi-fallback AnimeDoc search with title normalization & live-action filtering
 *  - Identifier extraction & caching (subjectId, detailPath, seasons, dubs)
 *  - Episode & season resolution (including movies se=0, ep=0)
 *  - SUB / DUB variant switching via subject.dubs
 *  - Media source retrieval & normalization (MP4 + HLS .m3u8 + Stream Proxy)
 *  - Categorized pipeline errors for targeted UI messaging & stage-aware Retry
 *
 * All HTTP calls route through /api/animedoc/* (never exposing ANIMEDOC_API_KEY).
 */
import aniDocClient, { AniDocApiError } from '../api/client.js';
import { getAnimeDetails, getAccountInfo } from '../api/catalog.js';
import { searchAnime } from '../api/search.js';
import { fetchTenraiEpisodes } from '../api/tenrai.js';
import { normalizeTitleKey } from '../utils/animeNormalizer.js';

const resolvedMatchCache = new Map();
const subjectRegistryById = new Map();

const MOVIE_OR_SPINOFF_TOKENS = new Set([
  'movie',
  'film',
  'ova',
  'ona',
  'special',
  'recap',
  'live',
  'action',
  'shippuden',
  'boruto',
  'brotherhood',
]);

const DUB_TITLE_TAG_REGEX = /\[(?:english|dub|eng\s*dub)\]|\((?:english|dub|eng\s*dub)\)/i;
const SEASON_SUFFIX_REGEX =
  /(?:[:\-–—]?\s*(?:season\s*(\d+)|(\d+)(?:st|nd|rd|th)\s*season|part\s*(\d+)|cour\s*(\d+)|\bs(\d+)\b))$/i;

/**
 * Structured pipeline error identifying which stage failed and why.
 */
export class AnimeDocPipelineError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'AnimeDocPipelineError';
    this.code = options.code || 'stream_resolution_failed';
    this.stage = options.stage || 'sources';
    this.title = options.title || 'Unable to Resolve Stream';
    this.status = options.status ?? 0;
    this.retryAfter = options.retryAfter ?? null;
    this.resetsAt = options.resetsAt ?? null;
    this.retryable = options.retryable ?? true;
    this.availableModes = options.availableModes ?? null;
    this.details = options.details ?? null;
  }
}

export function normalizeAnimeTitle(title) {
  return normalizeTitleKey(title);
}

function getAnimeCacheKey(anime) {
  if (!anime) return null;
  if (typeof anime === 'string') return `title:${normalizeTitleKey(anime)}`;
  if (anime.anilistId) return `anilist:${anime.anilistId}`;
  if (anime.mal_id || anime.idMal) return `mal:${anime.mal_id || anime.idMal}`;
  const t =
    anime.rawEnglishTitle ||
    anime.englishTitle ||
    anime.romajiTitle ||
    (typeof anime.title === 'string' ? anime.title : anime.title?.english || anime.title?.romaji);
  return t ? `title:${normalizeTitleKey(t)}:${anime.format || ''}:${anime.year || ''}` : null;
}

function classifyApiError(err, stage) {
  if (err instanceof AnimeDocPipelineError) {
    return err;
  }

  if (err?.name === 'AbortError') {
    throw err;
  }

  if (err instanceof AniDocApiError) {
    if (err.isAuthError || err.code === 'server_configuration_error') {
      return new AnimeDocPipelineError(
        err.code === 'server_configuration_error'
          ? 'Server proxy is missing ANIMEDOC_API_KEY configuration.'
          : 'AnimeDoc API authentication failed. Verify ANIMEDOC_API_KEY on the server.',
        {
          code: 'auth_failed',
          stage,
          title: 'API Authentication Failed',
          status: err.status,
          retryable: false,
          details: err.details,
        }
      );
    }

    if (err.isRateLimited) {
      const waitInfo = err.isDailyQuotaExceeded
        ? 'Daily AnimeDoc request quota reached (resets at 00:00 UTC).'
        : err.retryAfter
          ? `Too many requests. Wait ${err.retryAfter}s and retry.`
          : 'AnimeDoc rate limit reached. Wait a moment and retry.';
      return new AnimeDocPipelineError(waitInfo, {
        code: 'rate_limited',
        stage,
        title: 'API Rate Limit Reached',
        status: 429,
        retryAfter: err.retryAfter,
        resetsAt: err.resetsAt,
        retryable: !err.isDailyQuotaExceeded,
        details: err.details,
      });
    }

    if (err.isPlanRestricted) {
      return new AnimeDocPipelineError(
        err.message || 'Your current AnimeDoc plan does not permit this operation.',
        {
          code: 'plan_restricted',
          stage,
          title: 'AnimeDoc Plan Restriction',
          status: 403,
          retryable: false,
          details: err.details,
        }
      );
    }

    if (err.isTimeout) {
      return new AnimeDocPipelineError('Request to AnimeDoc API timed out. Please retry.', {
        code: 'timeout',
        stage,
        title: 'Network Connection Failed',
        status: 504,
        retryable: true,
      });
    }

    if (err.isNetworkError || err.status === 0) {
      return new AnimeDocPipelineError(
        'Could not reach the AnimeDoc API proxy. Check your connection and retry.',
        {
          code: 'network_error',
          stage,
          title: 'Network Connection Failed',
          status: 0,
          retryable: true,
        }
      );
    }

    if (stage === 'detail') {
      return new AnimeDocPipelineError(
        err.message || 'Unable to retrieve anime details from AnimeDoc.',
        {
          code: 'detail_unavailable',
          stage: 'detail',
          title: 'Anime Detail Unavailable',
          status: err.status,
          retryable: true,
          details: err.details,
        }
      );
    }

    if (stage === 'sources' && err.isNotFound) {
      return new AnimeDocPipelineError(
        'AnimeDoc has no streaming sources for this episode yet.',
        {
          code: 'no_sources',
          stage: 'sources',
          title: 'No Streaming Sources Available',
          status: 404,
          retryable: true,
        }
      );
    }
  }

  const fallbackTitles = {
    search: 'Anime Search Failed',
    detail: 'Anime Detail Unavailable',
    sources: 'No Streaming Sources Available',
    playback: 'Video Source Unavailable',
  };

  return new AnimeDocPipelineError(
    err?.message || 'An unexpected error occurred while contacting AnimeDoc.',
    {
      code: stage === 'detail' ? 'detail_unavailable' : 'network_error',
      stage,
      title: fallbackTitles[stage] || 'Unable to Resolve Stream',
      status: err?.status ?? 0,
      retryable: true,
    }
  );
}

/**
 * Extracts season hint and stripped base title if a title contains "Season 2", "2nd Season", etc.
 */
function parseSeasonAndBaseTitle(rawTitle) {
  if (!rawTitle) return { baseTitle: '', seasonHint: null };
  const trimmed = String(rawTitle).trim();
  const match = trimmed.match(SEASON_SUFFIX_REGEX);
  if (!match) {
    return { baseTitle: trimmed, seasonHint: null };
  }
  const num = Number(match[1] || match[2] || match[3] || match[4] || match[5]);
  const baseTitle = trimmed.slice(0, match.index).replace(/[:\-–—\s]+$/, '').trim();
  return {
    baseTitle: baseTitle || trimmed,
    seasonHint: Number.isFinite(num) && num >= 1 ? num : null,
  };
}

/**
 * Extracts normalized metadata and ordered search fallbacks from an AniList/Jikan/Tenrai item.
 */
export function extractAnimeMetadata(anime) {
  if (!anime) {
    return {
      englishTitle: null,
      romajiTitle: null,
      nativeTitle: null,
      alternativeTitles: [],
      synonyms: [],
      searchQueries: [],
      normalizedTargets: new Map(),
      format: null,
      isMovieHint: false,
      year: null,
      seasonHint: null,
      animeId: null,
    };
  }

  if (typeof anime === 'string') {
    const { baseTitle, seasonHint } = parseSeasonAndBaseTitle(anime);
    const queries = [anime.trim()];
    if (baseTitle && normalizeTitleKey(baseTitle) !== normalizeTitleKey(anime)) {
      queries.push(baseTitle);
    }
    const normalizedTargets = new Map();
    queries.forEach((q, idx) => {
      const k = normalizeTitleKey(q);
      if (k && !normalizedTargets.has(k)) {
        normalizedTargets.set(k, idx === 0 ? 'primary' : 'base');
      }
    });

    return {
      englishTitle: anime.trim(),
      romajiTitle: null,
      nativeTitle: null,
      alternativeTitles: [],
      synonyms: [],
      searchQueries: queries,
      normalizedTargets,
      format: null,
      isMovieHint: false,
      year: null,
      seasonHint,
      animeId: null,
    };
  }

  const titleObj = typeof anime.title === 'object' && anime.title !== null ? anime.title : null;
  const englishTitle =
    anime.rawEnglishTitle ||
    titleObj?.english ||
    anime.title_english ||
    (anime.englishTitle && anime.englishTitle !== anime.romajiTitle ? anime.englishTitle : null) ||
    (typeof anime.title === 'string' ? anime.title : null);

  const romajiTitle =
    anime.rawRomajiTitle ||
    titleObj?.romaji ||
    anime.romajiTitle ||
    null;

  const userPreferredTitle =
    titleObj?.userPreferred ||
    anime.userPreferredTitle ||
    (typeof anime.title === 'string' ? anime.title : null);

  const nativeTitle =
    titleObj?.native ||
    anime.nativeTitle ||
    anime.title_japanese ||
    null;

  const rawAlternatives = [
    ...(Array.isArray(anime.alternativeTitles) ? anime.alternativeTitles : []),
    ...(Array.isArray(anime.titles) ? anime.titles.map((t) => t?.title || t) : []),
  ].filter((t) => typeof t === 'string' && t.trim());

  const synonyms = [
    ...(Array.isArray(anime.synonyms) ? anime.synonyms : []),
    ...(Array.isArray(anime.title_synonyms) ? anime.title_synonyms : []),
  ].filter((t) => typeof t === 'string' && t.trim());

  const format = anime.format ? String(anime.format).toUpperCase() : null;
  const isMovieHint = format === 'MOVIE' || Number(anime.subjectType) === 1;
  const year = Number(anime.year || anime.seasonYear) || null;
  const animeId = anime.anilistId || anime.mal_id || anime.idMal || anime.id || null;

  // Ordered candidate keywords: English -> Romaji -> UserPreferred -> Alternatives -> Synonyms -> Base -> Native
  const ordered = [];
  const seenKeys = new Set();
  const normalizedTargets = new Map();
  let detectedSeasonHint = null;

  const pushCandidate = (value, sourceType, allowForSearch = true) => {
    if (!value || typeof value !== 'string') return;
    const cleaned = value.trim();
    if (!cleaned) return;
    const norm = normalizeTitleKey(cleaned);

    if (norm && !normalizedTargets.has(norm)) {
      normalizedTargets.set(norm, sourceType);
    }

    if (!allowForSearch) return;
    const dedupeKey = norm || cleaned.toLowerCase();
    if (!seenKeys.has(dedupeKey)) {
      seenKeys.add(dedupeKey);
      ordered.push({ query: cleaned, sourceType });
    }
  };

  pushCandidate(englishTitle, 'english');
  pushCandidate(romajiTitle, 'romaji');
  pushCandidate(userPreferredTitle, 'preferred');

  for (const alt of rawAlternatives) {
    pushCandidate(alt, 'alternative');
  }
  for (const syn of synonyms) {
    pushCandidate(syn, 'synonym');
  }

  // Add base-title fallbacks (strip season suffix or colon subtitle) after primary/alt titles
  for (const source of [englishTitle, romajiTitle, userPreferredTitle]) {
    if (!source) continue;
    const { baseTitle, seasonHint } = parseSeasonAndBaseTitle(source);
    if (seasonHint && !detectedSeasonHint) {
      detectedSeasonHint = seasonHint;
    }
    if (baseTitle && normalizeTitleKey(baseTitle) !== normalizeTitleKey(source)) {
      pushCandidate(baseTitle, 'base_season');
    }
    const colonParts = source.split(/[:\-–—]\s+/);
    if (colonParts.length > 1 && colonParts[0].trim().length >= 3) {
      pushCandidate(colonParts[0].trim(), 'base_subtitle');
    }
  }

  if (nativeTitle) {
    pushCandidate(nativeTitle, 'native');
  }

  return {
    englishTitle,
    romajiTitle,
    nativeTitle,
    alternativeTitles: rawAlternatives,
    synonyms,
    searchQueries: ordered.map((o) => o.query),
    normalizedTargets,
    format,
    isMovieHint,
    year,
    seasonHint: detectedSeasonHint,
    animeId,
  };
}

/**
 * Checks whether an AnimeDoc item is genuinely anime/animation rather than live-action.
 */
function isAnimeOrAnimationItem(item) {
  const genres = Array.isArray(item.rawGenres)
    ? item.rawGenres
    : Array.isArray(item.genres)
      ? item.genres
      : [];

  const lowerGenres = genres.map((g) => String(g).toLowerCase().trim());

  if (lowerGenres.length > 0) {
    const hasAnimeTag = lowerGenres.some(
      (g) => g.includes('anime') || g.includes('animation') || g.includes('donghua')
    );
    return hasAnimeTag;
  }

  // When genre metadata is absent, allow Japan-origin entries only (reject US/IN/NG/KR live action)
  const country = String(item.country || '').toLowerCase();
  if (country && country !== 'japan') {
    return false;
  }
  return true;
}

function tokenJaccardScore(normA, normB) {
  if (!normA || !normB) return { overlap: 0, extraDiffTokens: 0 };
  const aTokens = normA.split(' ').filter(Boolean);
  const bTokens = normB.split(' ').filter(Boolean);
  const setA = new Set(aTokens);
  const setB = new Set(bTokens);
  let shared = 0;
  for (const t of setA) {
    if (setB.has(t)) shared += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  const overlap = union > 0 ? shared / union : 0;

  let extraDiffTokens = 0;
  for (const t of setB) {
    if (!setA.has(t) && MOVIE_OR_SPINOFF_TOKENS.has(t)) {
      extraDiffTokens += 1;
    }
  }
  for (const t of setA) {
    if (!setB.has(t) && MOVIE_OR_SPINOFF_TOKENS.has(t)) {
      extraDiffTokens += 1;
    }
  }
  return { overlap, extraDiffTokens, shared, aCount: setA.size, bCount: setB.size };
}

/**
 * Scores an AnimeDoc search candidate against extracted anime metadata.
 * Returns null if rejected (live-action or incompatible format/title).
 */
function scoreCandidate(item, meta) {
  if (!item?.subjectId || !item?.detailPath) return null;

  if (!isAnimeOrAnimationItem(item)) {
    return null;
  }

  const rawTitle = String(item.title || '');
  const candNorm = normalizeTitleKey(rawTitle);
  if (!candNorm) return null;

  const isDubVariant = DUB_TITLE_TAG_REGEX.test(rawTitle);
  const candBase = parseSeasonAndBaseTitle(rawTitle);
  const candBaseNorm = normalizeTitleKey(candBase.baseTitle);

  let titleScore = 0;
  let matchedBy = null;
  let exactMatch = false;

  for (const [targetNorm, sourceType] of meta.normalizedTargets.entries()) {
    if (!targetNorm) continue;

    if (candNorm === targetNorm) {
      const isParentMatch = sourceType === 'base_season' && candBase.seasonHint === null;
      const weight =
        sourceType === 'english' || sourceType === 'romaji' || sourceType === 'preferred' || sourceType === 'primary'
          ? 120
          : sourceType === 'alternative' || sourceType === 'synonym'
            ? 105
            : isParentMatch
              ? 90
              : sourceType === 'base_season'
                ? 88
                : 80;
      if (weight > titleScore) {
        titleScore = weight;
        matchedBy = isParentMatch ? 'parent_series' : sourceType;
        exactMatch = sourceType !== 'base_subtitle' && !isParentMatch;
      }
      continue;
    }

    // Parent AnimeDoc entry matching a seasonal AniList entry (e.g. "Attack on Titan" for "Attack on Titan Season 2")
    if (
      sourceType === 'base_season' &&
      candBaseNorm === targetNorm &&
      candBase.seasonHint === null
    ) {
      if (90 > titleScore) {
        titleScore = 90;
        matchedBy = 'parent_series';
        exactMatch = false;
      }
      continue;
    }

    const { overlap, extraDiffTokens, shared, aCount, bCount } = tokenJaccardScore(targetNorm, candNorm);
    if (shared > 0 && (overlap >= 0.55 || (shared >= Math.min(aCount, bCount) && Math.min(aCount, bCount) >= 2))) {
      let fuzzy = Math.round(overlap * 80) - extraDiffTokens * 25;
      if (candNorm.startsWith(targetNorm) || targetNorm.startsWith(candNorm)) {
        fuzzy += 10;
      }
      if (fuzzy > titleScore) {
        titleScore = fuzzy;
        matchedBy = `${sourceType}_fuzzy`;
      }
    }
  }

  if (titleScore < 45) {
    return null;
  }

  let score = titleScore;

  // Format alignment: 1 = movie, 2 = series
  const candIsMovie = Number(item.subjectType) === 1 || item.format === 'MOVIE';
  if (meta.isMovieHint) {
    score += candIsMovie ? 30 : -65;
  } else if (meta.format === 'TV' || meta.format === 'TV_SHORT' || meta.format === 'ONA') {
    score += !candIsMovie ? 25 : -55;
  }

  // Year alignment
  if (meta.year && item.year) {
    const diff = Math.abs(Number(meta.year) - Number(item.year));
    if (diff === 0) {
      score += 25;
    } else if (diff === 1) {
      score += 15;
    } else if (diff >= 4) {
      // Allow parent multi-season series that started earlier than the requested sequel season
      const isParentOlder = matchedBy === 'parent_series' && Number(item.year) < Number(meta.year);
      score += isParentOlder ? 0 : -25;
    }
  }

  // Prefer entries with resources available and prefer original (SUB) over [English] dub duplicates by default
  if (item.hasResource === false) {
    score -= 40;
  } else {
    score += 15;
  }

  if (isDubVariant) {
    score -= 12;
  }

  // Explicit Anime/Animation genre confidence boost
  if (
    Array.isArray(item.rawGenres) &&
    item.rawGenres.some((g) => /\b(anime|animation)\b/i.test(String(g)))
  ) {
    score += 10;
  }

  return {
    item,
    score,
    exactMatch,
    matchedBy,
    candNorm,
    isDubVariant,
  };
}

/**
 * Picks the best candidate from scored search results or throws on ambiguity.
 */
function selectBestMatch(scoredCandidates) {
  if (!scoredCandidates.length) return null;

  const sorted = [...scoredCandidates].sort((a, b) => b.score - a.score);
  const top = sorted[0];

  if (top.score < 70) {
    return null;
  }

  // Check for ambiguity against another distinct anime (ignoring SUB vs [English] dub of same title)
  const runnerUp = sorted.find(
    (c) =>
      c.item.subjectId !== top.item.subjectId &&
      c.candNorm !== top.candNorm
  );

  if (
    runnerUp &&
    runnerUp.score >= 70 &&
    top.score - runnerUp.score <= 8 &&
    !top.exactMatch
  ) {
    throw new AnimeDocPipelineError(
      `Multiple matching anime titles were found in AnimeDoc ("${top.item.title}" vs "${runnerUp.item.title}"). Open Details or refine the title to avoid loading the wrong anime.`,
      {
        code: 'ambiguous_match',
        stage: 'search',
        title: 'Multiple Matching Anime Found',
        retryable: true,
        details: {
          candidates: [top.item.title, runnerUp.item.title],
        },
      }
    );
  }

  return top;
}

/**
 * Searches AnimeDoc using English title -> Romaji -> Alternatives/Synonyms -> Native fallbacks.
 * Returns normalized identifiers (`subjectId`, `detailPath`, `isMovie`, `requestedSeasonHint`).
 */
export async function searchAnimeDocAnime(anime, { forceRefresh = false, signal } = {}) {
  if (anime?.subjectId && anime?.detailPath) {
    const direct = {
      subjectId: String(anime.subjectId),
      detailPath: anime.detailPath,
      title: typeof anime.title === 'string' ? anime.title : anime.englishTitle || anime.romajiTitle || 'Anime',
      subjectType: Number(anime.subjectType) || (String(anime.format).toUpperCase() === 'MOVIE' ? 1 : 2),
      isMovie: Number(anime.subjectType) === 1 || String(anime.format).toUpperCase() === 'MOVIE',
      year: anime.year || null,
      matchedBy: 'existing_identifiers',
      requestedSeasonHint: null,
    };
    subjectRegistryById.set(direct.subjectId, direct);
    return direct;
  }

  const cacheKey = getAnimeCacheKey(anime);
  if (!forceRefresh && cacheKey && resolvedMatchCache.has(cacheKey)) {
    return resolvedMatchCache.get(cacheKey);
  }

  const meta = extractAnimeMetadata(anime);
  if (meta.searchQueries.length === 0) {
    throw new AnimeDocPipelineError('No anime title is available to search AnimeDoc.', {
      code: 'not_found',
      stage: 'search',
      title: 'Anime Not Found in AnimeDoc',
      retryable: false,
    });
  }

  const queriesToRun = meta.searchQueries.slice(0, 5);
  const aggregatedBySubject = new Map();
  let lastApiError = null;
  let hadSuccessfulSearch = false;

  for (const keyword of queriesToRun) {
    try {
      const res = await searchAnime({
        keyword,
        page: 1,
        perPage: 15,
        subjectType: meta.isMovieHint ? 1 : 0,
        forceRefresh,
        signal,
      });

      hadSuccessfulSearch = true;

      for (const item of res.items || []) {
        const scored = scoreCandidate(item, meta);
        if (!scored) continue;
        const prev = aggregatedBySubject.get(item.subjectId);
        if (!prev || scored.score > prev.score) {
          aggregatedBySubject.set(item.subjectId, scored);
        }
      }

      // Stop searching fallbacks immediately once we have a high-confidence match
      const currentCandidates = Array.from(aggregatedBySubject.values());
      const highConfidence = currentCandidates.some((c) => c.score >= 110 && c.exactMatch);
      if (highConfidence) {
        break;
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      const classified = classifyApiError(err, 'search');
      // Auth failure or rate limit should surface immediately instead of burning more fallback queries
      if (
        classified.code === 'auth_failed' ||
        classified.code === 'rate_limited' ||
        classified.code === 'plan_restricted'
      ) {
        throw classified;
      }
      lastApiError = classified;
    }
  }

  if (!hadSuccessfulSearch && lastApiError) {
    throw lastApiError;
  }

  const best = selectBestMatch(Array.from(aggregatedBySubject.values()));
  if (!best) {
    throw new AnimeDocPipelineError(
      `No matching anime entry was found in AnimeDoc for "${meta.englishTitle || meta.romajiTitle || queriesToRun[0]}".`,
      {
        code: 'not_found',
        stage: 'search',
        title: 'Anime Not Found in AnimeDoc',
        retryable: true,
        details: { queriesTried: queriesToRun },
      }
    );
  }

  const resolved = {
    subjectId: String(best.item.subjectId),
    detailPath: best.item.detailPath,
    title: best.item.title,
    subjectType: Number(best.item.subjectType) || (best.item.format === 'MOVIE' ? 1 : 2),
    isMovie: best.item.format === 'MOVIE' || Number(best.item.subjectType) === 1,
    year: best.item.year || null,
    matchedBy: best.matchedBy,
    requestedSeasonHint:
      best.matchedBy === 'parent_series' && meta.seasonHint ? meta.seasonHint : null,
    confidence: best.score,
  };

  if (cacheKey) {
    resolvedMatchCache.set(cacheKey, resolved);
  }
  subjectRegistryById.set(resolved.subjectId, resolved);

  return resolved;
}

/**
 * Retrieves full AnimeDoc title details, seasons, and dub variants by detailPath.
 */
export async function getAnimeDocDetails(detailPath, { forceRefresh = false, signal } = {}) {
  if (!detailPath) {
    throw new AnimeDocPipelineError('Missing AnimeDoc detailPath for detail lookup.', {
      code: 'detail_unavailable',
      stage: 'detail',
      title: 'Anime Detail Unavailable',
      retryable: false,
    });
  }

  try {
    const detail = await getAnimeDetails(detailPath, { forceRefresh, signal });
    if (!detail?.subject?.subjectId) {
      throw new AnimeDocPipelineError('AnimeDoc detail response did not include subject metadata.', {
        code: 'detail_unavailable',
        stage: 'detail',
        title: 'Anime Detail Unavailable',
        retryable: true,
      });
    }

    const seasons = Array.isArray(detail.seasons) ? detail.seasons : [];
    const isMovie =
      Number(detail.subject.subjectType) === 1 ||
      (seasons.length === 1 && Number(seasons[0]?.se) === 0 && Number(seasons[0]?.maxEp) === 0);

    const record = {
      subjectId: String(detail.subject.subjectId),
      detailPath: detail.subject.detailPath || detailPath,
      title: detail.subject.title || detail.anime?.title || 'Anime',
      subjectType: Number(detail.subject.subjectType) || (isMovie ? 1 : 2),
      isMovie,
      seasons,
      dubs: Array.isArray(detail.dubs) ? detail.dubs : [],
      stars: Array.isArray(detail.stars) ? detail.stars : [],
      anime: detail.anime,
      subject: detail.subject,
    };

    subjectRegistryById.set(record.subjectId, record);
    return record;
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw classifyApiError(err, 'detail');
  }
}

export function getStreamProxyUrl(videoUrl) {
  if (!videoUrl) return '';
  return aniDocClient.buildProxyUrl('anime/stream-file/', { video_url: videoUrl });
}

function detectStreamFormat(url, item) {
  const lower = String(url || '').toLowerCase();
  if (lower.includes('.m3u8') || String(item?.format || '').toLowerCase() === 'hls') {
    return 'hls';
  }
  if (lower.includes('.webm')) return 'webm';
  if (lower.includes('.mp4')) return 'mp4';
  return 'mp4';
}

/**
 * Normalizes AnimeDoc media-sources response into a consistent structure for React players.
 */
export function normalizeMediaSources(
  mediaData,
  { streamProxyEnabled = false, audioMode = 'SUB', audioLabel = null } = {}
) {
  const rawList = Array.isArray(mediaData?.downloads)
    ? mediaData.downloads
    : Array.isArray(mediaData?.sources)
      ? mediaData.sources
      : [];

  const validItems = rawList
    .filter((d) => d && !d.vipLocked && typeof d.url === 'string' && d.url.trim() !== '')
    .sort((a, b) => (Number(b.resolution) || 0) - (Number(a.resolution) || 0));

  const upperMode = String(audioMode || 'SUB').toUpperCase() === 'DUB' ? 'DUB' : 'SUB';

  const sources = validItems.map((d, idx) => {
    const directUrl = d.url.trim();
    const format = detectStreamFormat(directUrl, d);
    const resolutionNum = Number(d.resolution) || 0;
    const quality = resolutionNum > 0 ? `${resolutionNum}p` : format === 'hls' ? 'Auto (HLS)' : 'Auto';
    // Stream Proxy supports byte-range video files; HLS playlists require direct/relative segment resolution
    const proxyUrl = streamProxyEnabled && format !== 'hls' ? getStreamProxyUrl(directUrl) : null;

    return {
      id: String(d.id || `${resolutionNum || 'stream'}-${format}-${idx}`),
      name: resolutionNum > 0 ? `${resolutionNum}p` : format === 'hls' ? 'HLS Stream' : `Stream ${idx + 1}`,
      url: proxyUrl || directUrl,
      directUrl,
      proxyUrl,
      quality,
      resolution: resolutionNum,
      format,
      codec: d.codecName || (format === 'hls' ? 'hls' : 'h264'),
      size: d.size ?? null,
      duration: d.duration ?? null,
      audioLanguage: audioLabel || (upperMode === 'DUB' ? 'English (DUB)' : 'Original (SUB)'),
      type: upperMode.toLowerCase(),
    };
  });

  const captions = Array.isArray(mediaData?.captions)
    ? mediaData.captions.filter((c) => c && typeof c.url === 'string' && c.url.trim() !== '')
    : [];

  return {
    sources,
    captions,
    playable: Boolean(mediaData?.playable && sources.length > 0),
    hasResource: Boolean(mediaData?.hasResource),
    resolved: mediaData?.resolved || null,
    hint: mediaData?.hint || null,
    ads: mediaData?.ads || null,
  };
}

function analyzeAudioVariants(dubs = [], currentDetailPath = '', currentTitle = '') {
  const list = Array.isArray(dubs) ? dubs : [];
  const originalEntry = list.find((d) => d?.original === true && d?.detailPath) || null;
  const englishDubEntry =
    list.find(
      (d) =>
        d &&
        !d.original &&
        d.detailPath &&
        (String(d.lanCode || '').toLowerCase().startsWith('en') ||
          /english/i.test(String(d.lanName || '')))
    ) ||
    list.find((d) => d && !d.original && d.detailPath) ||
    null;

  const matchedDubSelf = list.find((d) => d?.detailPath === currentDetailPath);
  const currentIsDub =
    matchedDubSelf?.original === false ||
    (DUB_TITLE_TAG_REGEX.test(String(currentTitle || '')) && !matchedDubSelf?.original);

  return {
    originalEntry,
    englishDubEntry,
    currentIsDub,
    subAvailable: !currentIsDub || Boolean(originalEntry),
    dubAvailable: currentIsDub || Boolean(englishDubEntry),
  };
}

/**
 * Retrieves normalized streaming sources for an AnimeDoc entry, episode, and audio mode.
 * Supports passing either `{ subjectId, detailPath, seasons, dubs, isMovie }` or a raw `subjectId`.
 */
export async function getAnimeDocSources(
  subjectRef,
  episode = 1,
  audioMode = 'SUB',
  options = {}
) {
  const requestedMode = String(audioMode || 'SUB').toUpperCase() === 'DUB' ? 'DUB' : 'SUB';
  const { forceRefresh = false, signal } = options;

  let subjectObj =
    typeof subjectRef === 'object' && subjectRef !== null
      ? { ...subjectRef }
      : subjectRegistryById.get(String(subjectRef || '')) || {
          subjectId: subjectRef ? String(subjectRef) : null,
          detailPath: options.detailPath || null,
        };

  if (!subjectObj.detailPath && !subjectObj.subjectId) {
    throw new AnimeDocPipelineError('AnimeDoc identifier is missing.', {
      code: 'not_found',
      stage: 'search',
      title: 'Anime Not Found in AnimeDoc',
      retryable: false,
    });
  }

  // Fetch intermediate details when seasons/dubs/subjectId aren't loaded yet
  if (
    subjectObj.detailPath &&
    (forceRefresh || !subjectObj.subjectId || !Array.isArray(subjectObj.seasons))
  ) {
    const detail = await getAnimeDocDetails(subjectObj.detailPath, { forceRefresh, signal });
    subjectObj = {
      ...subjectObj,
      ...detail,
    };
  }

  if (!subjectObj.subjectId || !subjectObj.detailPath) {
    throw new AnimeDocPipelineError(
      'Both AnimeDoc subjectId and detailPath are required to fetch media sources.',
      {
        code: 'detail_unavailable',
        stage: 'detail',
        title: 'Anime Detail Unavailable',
        retryable: true,
      }
    );
  }

  let targetSubjectId = String(subjectObj.subjectId);
  let targetDetailPath = subjectObj.detailPath;
  let seasons = Array.isArray(subjectObj.seasons) ? subjectObj.seasons : [];
  let dubs = Array.isArray(subjectObj.dubs) ? subjectObj.dubs : [];
  let isMovie =
    Boolean(subjectObj.isMovie) ||
    Number(subjectObj.subjectType) === 1 ||
    (seasons.length === 1 && Number(seasons[0]?.se) === 0 && Number(seasons[0]?.maxEp) === 0);

  if (!isMovie && seasons.length === 0 && subjectObj.subject?.hasResource === false) {
    throw new AnimeDocPipelineError('AnimeDoc lists no episodes for this title yet.', {
      code: 'no_episodes',
      stage: 'detail',
      title: 'No Episodes Available',
      retryable: true,
    });
  }

  // Resolve SUB vs DUB variant via subject.dubs (AnimeDoc serves dubs as separate detailPath entries)
  const audioInfo = analyzeAudioVariants(dubs, targetDetailPath, subjectObj.title);
  let activeMode = requestedMode;
  let audioLabel = requestedMode === 'DUB' ? 'English (DUB)' : 'Original (SUB)';

  if (requestedMode === 'DUB') {
    if (!audioInfo.dubAvailable) {
      throw new AnimeDocPipelineError(
        'English DUB is not available on AnimeDoc for this title.',
        {
          code: 'audio_mode_unavailable',
          stage: 'sources',
          title: 'Dub Audio Unavailable',
          retryable: false,
          availableModes: audioInfo.subAvailable ? ['SUB'] : [],
        }
      );
    }

    if (!audioInfo.currentIsDub && audioInfo.englishDubEntry?.detailPath) {
      const dubDetail = await getAnimeDocDetails(audioInfo.englishDubEntry.detailPath, {
        forceRefresh,
        signal,
      });
      targetSubjectId = dubDetail.subjectId;
      targetDetailPath = dubDetail.detailPath;
      if (dubDetail.seasons.length > 0) {
        seasons = dubDetail.seasons;
      }
      isMovie = dubDetail.isMovie;
      audioLabel = `${audioInfo.englishDubEntry.lanName || 'English'} (DUB)`;
    }
  } else if (requestedMode === 'SUB' && audioInfo.currentIsDub && audioInfo.originalEntry?.detailPath) {
    const subDetail = await getAnimeDocDetails(audioInfo.originalEntry.detailPath, {
      forceRefresh,
      signal,
    });
    targetSubjectId = subDetail.subjectId;
    targetDetailPath = subDetail.detailPath;
    if (subDetail.seasons.length > 0) {
      seasons = subDetail.seasons;
    }
    isMovie = subDetail.isMovie;
    audioLabel = `${audioInfo.originalEntry.lanName || 'Original'} (SUB)`;
  }

  const epInput =
    typeof episode === 'object' && episode !== null
      ? episode
      : { se: options.se, ep: episode };

  const defaultSeason =
    seasons.find((s) => Number(s.se) >= 1)?.se ?? 1;
  const effectiveSe = isMovie ? 0 : Math.max(Number(epInput.se ?? defaultSeason) || 1, 1);
  const effectiveEp = isMovie ? 0 : Math.max(Number(epInput.ep ?? 1) || 1, 1);

  // Check Stream Proxy feature (0 quota cost on /api/v2/account/)
  let streamProxyEnabled = false;
  try {
    const account = await getAccountInfo({ signal });
    streamProxyEnabled = Boolean(account?.features?.streamProxy);
  } catch {
    streamProxyEnabled = false;
  }

  let rawMedia;
  try {
    rawMedia = await aniDocClient.get(
      'anime/media-sources/',
      {
        subjectId: targetSubjectId,
        detailPath: targetDetailPath,
        se: effectiveSe,
        ep: effectiveEp,
      },
      {
        cache: false,
        signal,
      }
    );
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw classifyApiError(err, 'sources');
  }

  const normalized = normalizeMediaSources(rawMedia, {
    streamProxyEnabled,
    audioMode: activeMode,
    audioLabel,
  });

  return {
    found: true,
    subjectId: targetSubjectId,
    detailPath: targetDetailPath,
    title: subjectObj.title,
    isMovie,
    seasons,
    dubs,
    subAvailable: audioInfo.subAvailable,
    dubAvailable: audioInfo.dubAvailable,
    activeLanguage: activeMode.toLowerCase(),
    audioMode: activeMode,
    streamProxyEnabled,
    playable: normalized.playable,
    hasResource: normalized.hasResource,
    resolved: normalized.resolved || { se: effectiveSe, ep: effectiveEp },
    hint: normalized.hint,
    sources: normalized.sources,
    captions: normalized.captions,
    ads: normalized.ads,
  };
}

/**
 * Full end-to-end resolver for VideoModal and WatchPage:
 * 1. Reuses cached/resolved AnimeDoc identifiers if provided, else searches AnimeDoc
 * 2. Fetches AnimeDoc details (seasons + dubs) when needed
 * 3. Fetches normalized streaming sources + captions for the requested season/episode/audioMode
 */
export async function resolveAndFetchAnimeDocStream({
  anime,
  resolvedEntry = null,
  se,
  ep = 1,
  language = 'sub',
  forceRefresh = false,
  failedStage = null,
  signal,
} = {}) {
  const audioMode = String(language || 'sub').toUpperCase() === 'DUB' ? 'DUB' : 'SUB';

  let entry = resolvedEntry;
  if (!entry?.subjectId || !entry?.detailPath || (forceRefresh && failedStage === 'search')) {
    entry = await searchAnimeDocAnime(anime, { forceRefresh, signal });
  }

  const effectiveSeInput = se ?? entry.requestedSeasonHint ?? undefined;
  const needDetailRefresh = forceRefresh && failedStage === 'detail';

  const result = await getAnimeDocSources(
    entry,
    { se: effectiveSeInput, ep },
    audioMode,
    {
      forceRefresh: needDetailRefresh,
      signal,
    }
  );

  return {
    ...result,
    resolvedEntry: {
      subjectId: entry.subjectId,
      detailPath: entry.detailPath,
      title: result.title || entry.title,
      isMovie: result.isMovie,
      seasons: result.seasons,
      dubs: result.dubs,
      requestedSeasonHint: entry.requestedSeasonHint || null,
    },
  };
}

/**
 * Builds an episode list from real AniDoc seasons metadata and/or Tenrai episode metadata.
 */
export async function getEpisodesForAnime({
  detailPath,
  malId,
  se = null,
  fallbackCount,
  signal,
} = {}) {
  let seasons = [];
  let tenraiEpisodes = [];
  let dubs = [];
  let subjectId = null;

  if (detailPath) {
    try {
      const detail = await getAnimeDocDetails(detailPath, { signal });
      seasons = detail.seasons || [];
      dubs = detail.dubs || [];
      subjectId = detail.subjectId || null;
    } catch {
      // Allow Tenrai episode metadata fallback if AniDoc detail fails
    }
  }

  if (malId) {
    try {
      const tenraiData = await fetchTenraiEpisodes(malId, { page: 1, signal });
      tenraiEpisodes = tenraiData.episodes || [];
    } catch {
      // Tenrai may be unreachable or have no episode entries; continue with seasons
    }
  }

  if (seasons.length === 1 && Number(seasons[0]?.se) === 0 && Number(seasons[0]?.maxEp) === 0) {
    return {
      isMovie: true,
      subjectId,
      seasons,
      dubs,
      episodes: [
        {
          se: 0,
          ep: 0,
          num: 1,
          title: 'Full Movie',
          aired: null,
          filler: false,
          recap: false,
        },
      ],
    };
  }

  if (seasons.length > 0) {
    const episodes = [];
    const targetSeason =
      (se !== null ? seasons.find((s) => Number(s.se) === Number(se)) : null) ||
      seasons.find((s) => Number(s.se) >= 1) ||
      seasons[0];
    const maxEp = Math.max(Number(targetSeason?.maxEp) || 0, 0);

    for (let epNum = 1; epNum <= maxEp; epNum += 1) {
      const epMeta =
        Number(targetSeason.se) === 1
          ? tenraiEpisodes.find((te) => Number(te.mal_id) === epNum)
          : null;
      episodes.push({
        se: Number(targetSeason.se) || 1,
        ep: epNum,
        num: epNum,
        title: epMeta?.title || `Episode ${epNum}`,
        titleJapanese: epMeta?.title_japanese || null,
        aired: epMeta?.aired || null,
        filler: Boolean(epMeta?.filler),
        recap: Boolean(epMeta?.recap),
      });
    }

    return {
      isMovie: false,
      subjectId,
      seasons,
      dubs,
      episodes,
    };
  }

  if (tenraiEpisodes.length > 0) {
    return {
      isMovie: false,
      subjectId,
      seasons: [{ se: 1, maxEp: tenraiEpisodes.length }],
      dubs,
      episodes: tenraiEpisodes.map((te, idx) => ({
        se: 1,
        ep: Number(te.mal_id) || idx + 1,
        num: Number(te.mal_id) || idx + 1,
        title: te.title || `Episode ${idx + 1}`,
        titleJapanese: te.title_japanese || null,
        aired: te.aired || null,
        filler: Boolean(te.filler),
        recap: Boolean(te.recap),
      })),
    };
  }

  const total = Math.max(Number(fallbackCount) || 0, 0);
  return {
    isMovie: false,
    subjectId,
    seasons: total > 0 ? [{ se: 1, maxEp: total }] : [],
    dubs,
    episodes: Array.from({ length: Math.min(total, 200) }, (_, i) => ({
      se: 1,
      ep: i + 1,
      num: i + 1,
      title: `Episode ${i + 1}`,
      aired: null,
      filler: false,
      recap: false,
    })),
  };
}

export function clearResolvedAnimeDocCache(anime) {
  if (!anime) {
    resolvedMatchCache.clear();
    return;
  }
  const key = getAnimeCacheKey(anime);
  if (key) {
    resolvedMatchCache.delete(key);
  }
}

export default {
  AnimeDocPipelineError,
  extractAnimeMetadata,
  normalizeAnimeTitle,
  searchAnimeDocAnime,
  getAnimeDocDetails,
  getAnimeDocSources,
  normalizeMediaSources,
  resolveAndFetchAnimeDocStream,
  getEpisodesForAnime,
  getStreamProxyUrl,
  clearResolvedAnimeDocCache,
};
