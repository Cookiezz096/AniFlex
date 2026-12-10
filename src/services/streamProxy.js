/**
 * streamProxy.js
 *
 * Legacy compatibility wrapper delegating stream resolution to src/services/animedoc.js.
 * Does not invent or hardcode fake streaming embed URLs.
 */
import { resolveAndFetchAnimeDocStream } from './animedoc.js';

export function slugifyTitle(title) {
  if (!title) return 'anime';
  return String(title)
    .toLowerCase()
    .trim()
    .replace(/season\s*(\d+)/gi, 's$1')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function getAnimeStreams(animeOrTitle, episode = 1, language = 'sub') {
  const animeObj =
    typeof animeOrTitle === 'string'
      ? { title: animeOrTitle }
      : animeOrTitle || { title: 'Anime' };

  const result = await resolveAndFetchAnimeDocStream({
    anime: animeObj,
    ep: Number(episode) || 1,
    language,
  });

  return {
    success: result.playable,
    source: result.streamProxyEnabled ? 'animedoc-stream-proxy' : 'animedoc-media-sources',
    slug: slugifyTitle(animeObj.title),
    episode: Number(episode) || 1,
    servers: result.sources || [],
    captions: result.captions || [],
    hint: result.hint || null,
  };
}

export const streamProxy = {
  slugifyTitle,
  getAnimeStreams,
};

export default streamProxy;
