/**
 * animeNormalizer.js
 *
 * Shared normalization and cross-provider deduplication utilities for
 * AniList, Tenrai (MyAnimeList catalogue), and AniDoc responses.
 */

export function sanitizeText(htmlText, fallback = 'No synopsis available for this title.') {
  if (!htmlText) return fallback;
  return String(htmlText)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export function normalizeTitleKey(title) {
  if (!title) return '';
  return String(title)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/\[(?:english|dub|sub|4k|remastered|hd|uncensored)\]/gi, ' ')
    .replace(/\((?:tv|sub|dub|jp|en|english|japanese|\d{4})\)/gi, ' ')
    .replace(/[-–—:·•/]+/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseReleaseYear(releaseDate) {
  if (!releaseDate) return null;
  const match = String(releaseDate).match(/\d{4}/);
  return match ? Number(match[0]) : null;
}

function parseGenreList(rawGenre) {
  if (Array.isArray(rawGenre)) {
    return rawGenre
      .map((g) => (typeof g === 'string' ? g : g?.name))
      .filter(Boolean);
  }
  if (typeof rawGenre === 'string') {
    return rawGenre
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
  }
  return [];
}

function deriveMaturity(score, isAdult = false, rawRating = '') {
  if (isAdult || String(rawRating).toLowerCase().includes('rx')) return '18+';
  if (String(rawRating).includes('R - 17') || String(rawRating).includes('R+')) return 'TV-MA';
  if (String(rawRating).includes('PG-13')) return 'TV-14';
  if (String(rawRating).includes('G -') || String(rawRating).includes('PG -')) return 'TV-PG';
  if (score && score >= 80) return 'TV-MA';
  return 'TV-14';
}

/**
 * Normalizes an item returned by AniDoc endpoints (home, section, trending, browse, search, detail).
 */
export function normalizeAniDocItem(item, detailData = null) {
  if (!item) return null;

  const subject = detailData?.subject || item;
  const coverUrl =
    typeof subject.cover === 'string'
      ? subject.cover
      : subject.cover?.url || item.cover?.url || (typeof item.cover === 'string' ? item.cover : '');

  const backdropUrl = subject.backdrop || item.backdrop || coverUrl || '';
  const rawRatingNum = parseFloat(subject.imdbRatingValue ?? subject.rating ?? item.rating);
  const hasValidScore = Number.isFinite(rawRatingNum) && rawRatingNum > 0;
  const normalizedScore = hasValidScore
    ? rawRatingNum <= 10
      ? Math.round(rawRatingNum * 10)
      : Math.round(rawRatingNum)
    : null;

  const seasons = detailData?.resource?.seasons || item.seasons || [];
  const isMovieBySeasons =
    seasons.length === 1 && Number(seasons[0]?.se) === 0 && Number(seasons[0]?.maxEp) === 0;
  const isMovie = Number(subject.subjectType) === 1 || isMovieBySeasons;

  const totalEpisodesFromSeasons = seasons.reduce((sum, s) => {
    const ep = Number(s?.maxEp);
    return sum + (Number.isFinite(ep) && ep > 0 ? ep : 0);
  }, 0);

  const episodes = isMovie
    ? 1
    : totalEpisodesFromSeasons > 0
      ? totalEpisodesFromSeasons
      : Number(item.episodes) || null;

  const genres = parseGenreList(subject.genre || item.genre);
  const year = parseReleaseYear(subject.releaseDate || item.releaseDate);
  const title = subject.title || item.title || 'Untitled';
  const subjectId = subject.subjectId || item.subjectId || null;
  const detailPath = subject.detailPath || item.detailPath || null;

  return {
    id: detailPath || (subjectId ? `animedoc-${subjectId}` : normalizeTitleKey(title)),
    subjectId: subjectId ? String(subjectId) : null,
    detailPath,
    subjectType: Number(subject.subjectType) || (isMovie ? 1 : 2),
    anilistId: null,
    mal_id: null,
    idMal: null,
    title,
    englishTitle: title,
    romajiTitle: title,
    userPreferredTitle: title,
    nativeTitle: '',
    backdrop: backdropUrl,
    poster: coverUrl || backdropUrl,
    coverImage: {
      extraLarge: coverUrl || backdropUrl,
      large: coverUrl || backdropUrl,
    },
    images: coverUrl
      ? { jpg: { image_url: coverUrl, large_image_url: coverUrl } }
      : undefined,
    bannerImage: backdropUrl || null,
    rating: normalizedScore ? `${normalizedScore}% Match` : 'AniDoc',
    score: normalizedScore,
    imdbScore: hasValidScore ? rawRatingNum : null,
    malScore: null,
    rank: null,
    popularity: null,
    maturity: deriveMaturity(normalizedScore),
    episodes: episodes || (isMovie ? 1 : null),
    duration: isMovie ? 'Movie' : episodes ? `${episodes} Ep` : 'Series',
    year,
    releaseDate: subject.releaseDate || item.releaseDate || null,
    desc: sanitizeText(subject.description || item.description, 'Available to stream via AniDoc.'),
    genres: genres.length > 0 ? genres : ['Anime'],
    rawGenres: genres,
    format: isMovie ? 'MOVIE' : 'TV',
    status: subject.status || 'AVAILABLE',
    country: subject.countryName || subject.country || item.country || null,
    subtitles: subject.subtitles || item.subtitles || null,
    hasResource: subject.hasResource ?? item.hasResource ?? true,
    playable: item.playable || null,
    dubs: Array.isArray(subject.dubs) ? subject.dubs : [],
    seasons,
    stars: Array.isArray(detailData?.stars) ? detailData.stars : [],
    previewVideoUrl: subject.trailer || item.trailer || null,
    trailer: item.youtubeId ? { youtube_id: item.youtubeId, site: 'youtube' } : null,
    sourceProvider: 'animedoc',
    providers: ['animedoc'],
  };
}

/**
 * Normalizes a Tenrai v1 (Jikan v4-compatible) anime resource into the unified Anikai model.
 */
export function normalizeTenraiItem(item) {
  if (!item) return null;

  const malId = item.mal_id;
  const poster =
    item.images?.jpg?.large_image_url ||
    item.images?.jpg?.image_url ||
    item.images?.webp?.large_image_url ||
    item.images?.webp?.image_url ||
    '';

  const trailerThumb = item.trailer?.images?.maximum_image_url || item.trailer?.images?.large_image_url;
  const backdrop = trailerThumb || poster;
  const malScore = typeof item.score === 'number' && item.score > 0 ? item.score : null;
  const score = malScore ? Math.round(malScore * 10) : null;
  const genres = [
    ...(item.genres || []),
    ...(item.themes || []),
  ]
    .map((g) => g?.name)
    .filter(Boolean);

  const title = item.title_english || item.title || 'Untitled Anime';
  const episodes = item.episodes || null;
  const year = item.year || item.aired?.prop?.from?.year || parseReleaseYear(item.aired?.from);
  const format = item.type ? String(item.type).toUpperCase() : 'TV';
  const synonyms = Array.isArray(item.title_synonyms) ? item.title_synonyms.filter(Boolean) : [];
  const altFromTitles = Array.isArray(item.titles)
    ? item.titles.map((t) => t?.title).filter(Boolean)
    : [];
  const alternativeTitles = Array.from(
    new Set([item.title_english, item.title, ...altFromTitles, ...synonyms].filter(Boolean))
  );

  return {
    id: malId,
    mal_id: malId,
    idMal: malId,
    anilistId: null,
    subjectId: null,
    detailPath: null,
    title,
    englishTitle: item.title_english || title,
    romajiTitle: item.title || title,
    rawEnglishTitle: item.title_english || null,
    rawRomajiTitle: item.title || null,
    userPreferredTitle: title,
    nativeTitle: item.title_japanese || '',
    synonyms,
    alternativeTitles,
    backdrop,
    poster,
    coverImage: {
      extraLarge: poster,
      large: item.images?.jpg?.image_url || poster,
    },
    images: item.images,
    bannerImage: trailerThumb || null,
    rating: score ? `${score}% Match` : 'MAL',
    score,
    malScore,
    rank: item.rank || null,
    popularity: item.popularity || null,
    members: item.members || null,
    maturity: deriveMaturity(score, false, item.rating),
    episodes,
    duration: format === 'MOVIE' ? 'Movie' : episodes ? `${episodes} Ep` : item.duration || 'Series',
    year,
    desc: sanitizeText(item.synopsis),
    genres: genres.length > 0 ? genres : ['Anime'],
    format,
    status: item.status || 'UNKNOWN',
    malUrl: item.url || null,
    trailer: item.trailer?.youtube_id
      ? {
          youtube_id: item.trailer.youtube_id,
          url: item.trailer.url || null,
          embed_url: item.trailer.embed_url || null,
          site: 'youtube',
        }
      : null,
    sourceProvider: 'tenrai',
    providers: ['tenrai'],
  };
}

/**
 * Normalizes a Tenrai /anime/{id}/recommendations entry into the Anikai model.
 */
export function normalizeTenraiRecommendation(rec) {
  const entry = rec?.entry;
  if (!entry?.mal_id) return null;

  const poster =
    entry.images?.jpg?.large_image_url ||
    entry.images?.jpg?.image_url ||
    entry.images?.webp?.large_image_url ||
    entry.images?.webp?.image_url ||
    '';

  return {
    id: entry.mal_id,
    mal_id: entry.mal_id,
    idMal: entry.mal_id,
    anilistId: null,
    subjectId: null,
    detailPath: null,
    title: entry.title || 'Recommended Anime',
    englishTitle: entry.title || 'Recommended Anime',
    romajiTitle: entry.title || 'Recommended Anime',
    userPreferredTitle: entry.title || 'Recommended Anime',
    nativeTitle: '',
    backdrop: poster,
    poster,
    coverImage: {
      extraLarge: poster,
      large: entry.images?.jpg?.image_url || poster,
    },
    images: entry.images,
    bannerImage: null,
    rating: rec.votes ? `${rec.votes} Votes` : 'Recommended',
    score: null,
    malScore: null,
    rank: null,
    popularity: null,
    maturity: 'TV-14',
    episodes: null,
    duration: 'Series',
    year: null,
    desc: rec.votes
      ? `Recommended by ${rec.votes} MyAnimeList community members.`
      : 'Recommended title from MyAnimeList.',
    genres: ['Anime'],
    format: 'TV',
    status: 'UNKNOWN',
    malUrl: entry.url || null,
    votes: rec.votes || 0,
    trailer: null,
    sourceProvider: 'tenrai',
    providers: ['tenrai'],
  };
}

// Backwards-compatible alias
export const normalizeJikanItem = normalizeTenraiItem;

/**
 * Checks whether two normalized anime entries represent the same title across providers.
 */
export function isSameAnime(a, b) {
  if (!a || !b) return false;

  if (a.anilistId && b.anilistId && a.anilistId === b.anilistId) return true;
  if (a.mal_id && b.mal_id && Number(a.mal_id) === Number(b.mal_id)) return true;
  if (a.subjectId && b.subjectId && a.subjectId === b.subjectId) return true;
  if (a.detailPath && b.detailPath && a.detailPath === b.detailPath) return true;

  const keysA = new Set(
    [a.title, a.englishTitle, a.romajiTitle].map(normalizeTitleKey).filter(Boolean)
  );
  const keysB = [b.title, b.englishTitle, b.romajiTitle].map(normalizeTitleKey).filter(Boolean);

  return keysB.some((k) => keysA.has(k));
}

/**
 * Merges a secondary anime object into a primary anime object, enriching missing
 * metadata (MAL rank/score, AniDoc subjectId/detailPath, trailers, images) without duplicates.
 */
export function mergeAnimeRecord(primary, incoming) {
  if (!primary) return incoming;
  if (!incoming) return primary;

  const providers = Array.from(
    new Set([
      ...(primary.providers || (primary.sourceProvider ? [primary.sourceProvider] : [])),
      ...(incoming.providers || (incoming.sourceProvider ? [incoming.sourceProvider] : [])),
    ])
  );

  const mergedGenres = Array.from(
    new Set([...(primary.genres || []), ...(incoming.genres || [])])
  ).filter((g) => g && g !== 'Anime');

  const mergedSynonyms = Array.from(
    new Set([...(primary.synonyms || []), ...(incoming.synonyms || [])].filter(Boolean))
  );
  const mergedAlternativeTitles = Array.from(
    new Set([
      ...(primary.alternativeTitles || []),
      ...(incoming.alternativeTitles || []),
      primary.englishTitle,
      primary.romajiTitle,
      incoming.englishTitle,
      incoming.romajiTitle,
    ].filter(Boolean))
  );

  return {
    ...incoming,
    ...primary,
    id: primary.id ?? incoming.id,
    anilistId: primary.anilistId ?? incoming.anilistId ?? null,
    mal_id: primary.mal_id ?? incoming.mal_id ?? null,
    idMal: primary.idMal ?? incoming.idMal ?? null,
    rawEnglishTitle: primary.rawEnglishTitle ?? incoming.rawEnglishTitle ?? null,
    rawRomajiTitle: primary.rawRomajiTitle ?? incoming.rawRomajiTitle ?? null,
    synonyms: mergedSynonyms,
    alternativeTitles: mergedAlternativeTitles,
    subjectId: primary.subjectId ?? incoming.subjectId ?? null,
    detailPath: primary.detailPath ?? incoming.detailPath ?? null,
    subjectType: primary.subjectType ?? incoming.subjectType ?? null,
    rank: primary.rank ?? incoming.rank ?? null,
    malScore: primary.malScore ?? incoming.malScore ?? null,
    imdbScore: primary.imdbScore ?? incoming.imdbScore ?? null,
    members: primary.members ?? incoming.members ?? null,
    malUrl: primary.malUrl ?? incoming.malUrl ?? null,
    episodes: primary.episodes ?? incoming.episodes ?? null,
    year: primary.year ?? incoming.year ?? null,
    backdrop: primary.backdrop || incoming.backdrop,
    poster: primary.poster || incoming.poster,
    images: primary.images || incoming.images,
    desc:
      primary.desc && !primary.desc.startsWith('No synopsis') && !primary.desc.startsWith('Available to stream')
        ? primary.desc
        : incoming.desc || primary.desc,
    genres: mergedGenres.length > 0 ? mergedGenres : primary.genres || ['Anime'],
    trailer: primary.trailer || incoming.trailer || null,
    previewVideoUrl: primary.previewVideoUrl || incoming.previewVideoUrl || null,
    seasons: primary.seasons?.length ? primary.seasons : incoming.seasons || [],
    dubs: primary.dubs?.length ? primary.dubs : incoming.dubs || [],
    stars: primary.stars?.length ? primary.stars : incoming.stars || [],
    hasResource: primary.hasResource ?? incoming.hasResource ?? false,
    providers,
  };
}

/**
 * Combines and deduplicates one or more arrays of normalized anime items.
 * Earlier lists take priority as the primary record, enriched by later lists.
 */
export function deduplicateAnimeList(...lists) {
  const result = [];

  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item) continue;
      const existingIndex = result.findIndex((existing) => isSameAnime(existing, item));
      if (existingIndex === -1) {
        result.push(item);
      } else {
        result[existingIndex] = mergeAnimeRecord(result[existingIndex], item);
      }
    }
  }

  return result;
}
