/**
 * WatchPage.jsx
 *
 * Dedicated full-page streaming view hosting VideoPlayer, episode navigation,
 * SUB/DUB selection, and resolution/source switching.
 */
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Globe, Volume2, Server, RefreshCw } from 'lucide-react';
import VideoPlayer from '../components/VideoPlayer';
import { getAnimeDetails } from '../api/catalog';
import {
  getEpisodesForAnime,
  resolveAndFetchAnimeDocStream,
  AnimeDocPipelineError,
} from '../services/animedoc';

export default function WatchPage() {
  const { detailPath } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const se = Number(searchParams.get('se') || 1);
  const ep = Number(searchParams.get('ep') || 1);

  const [anime, setAnime] = useState(location.state?.anime || null);
  const [episodes, setEpisodes] = useState([]);
  const [language, setLanguage] = useState('sub');
  const [sources, setSources] = useState([]);
  const [activeSource, setActiveSource] = useState(null);
  const [sourceSwitchNonce, setSourceSwitchNonce] = useState(0);
  const [captions, setCaptions] = useState([]);
  const [dubAvailable, setDubAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const resolvedEntryRef = useRef(null);
  const requestIdRef = useRef(0);
  const failedStageRef = useRef(null);
  const retryForceRefreshRef = useRef(false);

  // Sync initial route state and load details if user opened /watch/:detailPath directly
  useEffect(() => {
    const routeAnime = location.state?.anime || null;
    setAnime(routeAnime);
    resolvedEntryRef.current =
      routeAnime?.subjectId && routeAnime?.detailPath
        ? {
            subjectId: String(routeAnime.subjectId),
            detailPath: routeAnime.detailPath,
            title: routeAnime.title,
            seasons: routeAnime.seasons,
            dubs: routeAnime.dubs,
          }
        : null;

    if (routeAnime || !detailPath) return;

    const controller = new AbortController();

    getAnimeDetails(decodeURIComponent(detailPath), { signal: controller.signal })
      .then((detail) => {
        if (!controller.signal.aborted && detail?.anime) {
          setAnime(detail.anime);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setErrorInfo({
            title: 'Anime Detail Unavailable',
            message: err?.message || 'Unable to load anime title.',
            retryable: true,
          });
        }
      });

    return () => controller.abort();
  }, [detailPath, location.key]);

  // Load episodes list
  useEffect(() => {
    const resolvedDetailPath =
      resolvedEntryRef.current?.detailPath ||
      anime?.detailPath ||
      (detailPath ? decodeURIComponent(detailPath) : null);
    if (!anime && !resolvedDetailPath) return;
    const controller = new AbortController();

    getEpisodesForAnime({
      detailPath: resolvedDetailPath,
      malId: anime?.mal_id || anime?.idMal,
      se,
      fallbackCount: anime?.episodes,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setEpisodes(res?.episodes || []);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [anime, detailPath, se]);

  // Load streaming media sources
  useEffect(() => {
    if (!anime && !detailPath) {
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const reqId = ++requestIdRef.current;
    const isRetry = retryForceRefreshRef.current;
    retryForceRefreshRef.current = false;
    const prevFailedStage = failedStageRef.current;

    setLoading(true);
    setErrorInfo(null);
    setSources([]);
    setActiveSource(null);
    setCaptions([]);

    const targetAnime = anime || { detailPath: decodeURIComponent(detailPath) };

    resolveAndFetchAnimeDocStream({
      anime: targetAnime,
      resolvedEntry: resolvedEntryRef.current,
      se,
      ep,
      language,
      forceRefresh: isRetry,
      failedStage: isRetry ? prevFailedStage : null,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted || reqId !== requestIdRef.current) return;
        failedStageRef.current = null;
        if (res.resolvedEntry) {
          resolvedEntryRef.current = res.resolvedEntry;
        }
        const loadedSources = Array.isArray(res.sources) ? res.sources : [];
        setSources(loadedSources);
        setActiveSource(loadedSources[0] || null);
        setSourceSwitchNonce((n) => n + 1);
        setCaptions(res.captions || []);
        setDubAvailable(Boolean(res.dubAvailable));

        if (!res.playable || loadedSources.length === 0) {
          failedStageRef.current = 'sources';
          setErrorInfo({
            title: 'No Streaming Sources Available',
            message: res.hint || 'No playable streams returned for this episode.',
            retryable: true,
          });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || reqId !== requestIdRef.current) return;
        setSources([]);
        setActiveSource(null);
        if (err instanceof AnimeDocPipelineError) {
          failedStageRef.current = err.stage;
          setErrorInfo({
            title: err.title,
            message: err.message,
            retryable: err.retryable,
            availableModes: err.availableModes,
          });
        } else {
          failedStageRef.current = 'sources';
          setErrorInfo({
            title: 'No Streaming Sources Available',
            message: err?.message || 'Failed to retrieve video streams.',
            retryable: true,
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && reqId === requestIdRef.current) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [anime, detailPath, se, ep, language, reloadNonce]);

  const handleRetry = useCallback(() => {
    retryForceRefreshRef.current = true;
    setReloadNonce((n) => n + 1);
  }, []);

  const handleRefreshSources = useCallback(() => {
    failedStageRef.current = 'sources';
    retryForceRefreshRef.current = true;
    setReloadNonce((n) => n + 1);
  }, []);

  const selectEpisode = (nextSe, nextEp) => {
    setSearchParams({ se: String(nextSe || 1), ep: String(nextEp) });
  };

  if (!anime && !detailPath) {
    return (
      <div className="min-h-screen bg-[#141414] pt-28 px-6 text-center text-white space-y-4">
        <p className="text-sm text-zinc-400">Select an anime from the catalog to start watching.</p>
        <Link
          to="/browse"
          className="inline-block rounded-lg bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700"
        >
          Browse Catalog
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#141414] text-white pt-24 pb-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to={
                anime?.detailPath || detailPath
                  ? `/anime/${encodeURIComponent(anime?.detailPath || detailPath)}`
                  : '/'
              }
              state={{ anime }}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white mb-1"
            >
              <ArrowLeft size={14} /> Back to Details
            </Link>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {anime?.title || 'Watch Anime'}{' '}
              <span className="text-red-500">· Episode {ep}</span>
            </h1>
          </div>
        </div>

        {/* Video Container */}
        <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-2xl">
          {loading ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-zinc-950">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-red-600 border-t-transparent" />
              <p className="text-xs text-zinc-400">Loading AnimeDoc media sources...</p>
            </div>
          ) : activeSource ? (
            <VideoPlayer
              sources={sources}
              activeSource={activeSource}
              captions={captions}
              title={`${anime?.title || 'Anime'} Episode ${ep}`}
              poster={anime?.backdrop || anime?.poster}
              sourceSwitchNonce={sourceSwitchNonce}
              onSourceChange={(src) => {
                setActiveSource(src);
                setSourceSwitchNonce((n) => n + 1);
              }}
              onRefreshSources={handleRefreshSources}
              onEnded={
                episodes.some((item) => Number(item.num) === ep + 1)
                  ? () => selectEpisode(se, ep + 1)
                  : undefined
              }
            />
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 p-6 text-center bg-zinc-950">
              <p className="text-sm font-bold text-red-500">
                {errorInfo?.title || 'No Streaming Sources Available'}
              </p>
              <p className="max-w-md text-xs text-zinc-400">
                {errorInfo?.message || 'No playable streams were returned for this episode.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {errorInfo?.availableModes?.includes('SUB') && (
                  <button
                    onClick={() => setLanguage('sub')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <Globe size={13} /> Switch to SUB
                  </button>
                )}
                {errorInfo?.retryable !== false && (
                  <button
                    onClick={handleRetry}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <RefreshCw size={13} /> Retry
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Audio & Server Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/90 p-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLanguage('sub')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                language === 'sub' ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              <Globe size={13} /> SUB
            </button>
            <button
              onClick={() => setLanguage('dub')}
              disabled={!loading && !dubAvailable && language === 'sub' && sources.length > 0}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                language === 'dub'
                  ? 'bg-red-600 text-white'
                  : !loading && !dubAvailable && sources.length > 0
                    ? 'bg-zinc-800/40 text-zinc-600 cursor-not-allowed'
                    : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              <Volume2 size={13} /> DUB
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
              Sources:
            </span>
            {!loading && sources.length === 0 && (
              <span className="text-xs text-zinc-500">None available</span>
            )}
            {sources.map((src) => {
              const active = activeSource?.url === src.url;
              return (
                <button
                  key={src.id}
                  onClick={() => {
                    setActiveSource(src);
                    setSourceSwitchNonce((n) => n + 1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold border transition ${
                    active
                      ? 'border-white bg-white text-black'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  <Server size={12} /> {src.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Episode Grid */}
        {episodes.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold text-white">Episodes</h2>
            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
              {episodes.map((item) => {
                const targetEp = item.ep ?? item.num;
                const isActive = Number(targetEp) === ep;
                return (
                  <button
                    key={`${item.se}-${item.num}`}
                    onClick={() => selectEpisode(item.se || se, targetEp)}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold transition ${
                      isActive
                        ? 'border-red-500 bg-red-600 text-white'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-500 hover:text-white'
                    }`}
                  >
                    Ep {item.num}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
