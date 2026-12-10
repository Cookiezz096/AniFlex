/**
 * media.js
 *
 * Compatibility facade delegating AnimeDoc episode & streaming resolution
 * to src/services/animedoc.js (the canonical AnimeDoc search-to-stream pipeline).
 */
import {
  AnimeDocPipelineError,
  searchAnimeDocAnime,
  getAnimeDocDetails,
  getAnimeDocSources,
  normalizeMediaSources,
  resolveAndFetchAnimeDocStream,
  getEpisodesForAnime,
  getStreamProxyUrl,
} from '../services/animedoc.js';

export {
  AnimeDocPipelineError,
  searchAnimeDocAnime,
  getAnimeDocDetails,
  getAnimeDocSources,
  normalizeMediaSources,
  resolveAndFetchAnimeDocStream,
  getEpisodesForAnime,
  getStreamProxyUrl,
};

export async function getMediaSources({
  subjectId,
  detailPath,
  se = 1,
  ep = 1,
  audioMode = 'SUB',
  forceRefresh = false,
  signal,
} = {}) {
  const res = await getAnimeDocSources(
    { subjectId, detailPath },
    { se, ep },
    audioMode,
    { forceRefresh, signal }
  );

  return {
    downloads: res.sources.map((s) => ({
      id: s.id,
      url: s.directUrl || s.url,
      resolution: s.resolution,
      codecName: s.codec,
      size: s.size,
      duration: s.duration,
      format: s.format,
    })),
    sources: res.sources,
    captions: res.captions,
    playable: res.playable,
    hasResource: res.hasResource,
    resolved: res.resolved,
    hint: res.hint,
    ads: res.ads,
  };
}

export async function resolveAniDocSubject(anime, options = {}) {
  try {
    return await searchAnimeDocAnime(anime, options);
  } catch (err) {
    if (err instanceof AnimeDocPipelineError && err.code === 'not_found') {
      return null;
    }
    throw err;
  }
}

export async function resolveAndFetchMedia(options = {}) {
  return resolveAndFetchAnimeDocStream(options);
}

export default {
  AnimeDocPipelineError,
  searchAnimeDocAnime,
  getAnimeDocDetails,
  getAnimeDocSources,
  resolveAniDocSubject,
  resolveAndFetchMedia,
  resolveAndFetchAnimeDocStream,
  getEpisodesForAnime,
  getMediaSources,
  getStreamProxyUrl,
};
