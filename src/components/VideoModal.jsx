import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  resolveAndFetchAnimeDocStream,
  getEpisodesForAnime,
  AnimeDocPipelineError,
} from '../services/animedoc';
import VideoPlayer from './VideoPlayer';
import {
  X,
  Film,
  Volume2,
  Globe,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Server,
  Maximize2,
  ExternalLink,
} from 'lucide-react';

export default function VideoModal({ anime, animeTitle, episodeNumber, initialEpisode, onClose }) {
  const resolvedTitle = useMemo(() => {
    if (animeTitle) return animeTitle;
    if (typeof anime === 'string') return anime;
    return anime?.title?.english || anime?.title?.romaji || anime?.title || 'Anime Stream';
  }, [anime, animeTitle]);

  const initialIsMovie =
    String(anime?.format || '').toUpperCase() === 'MOVIE' || Number(anime?.subjectType) === 1;

  const [resolvedEntry, setResolvedEntry] = useState(() =>
    anime?.subjectId && anime?.detailPath
      ? {
          subjectId: String(anime.subjectId),
          detailPath: anime.detailPath,
          title: resolvedTitle,
          isMovie: initialIsMovie,
          seasons: Array.isArray(anime?.seasons) ? anime.seasons : undefined,
          dubs: Array.isArray(anime?.dubs) ? anime.dubs : undefined,
        }
      : null
  );
  const resolvedEntryRef = useRef(resolvedEntry);

  const [seasons, setSeasons] = useState(Array.isArray(anime?.seasons) ? anime.seasons : []);
  const [currentSeason, setCurrentSeason] = useState(() => {
    if (initialIsMovie) return 0;
    return anime?.seasons?.[0]?.se ? Number(anime.seasons[0].se) : 1;
  });
  const [currentEpisode, setCurrentEpisode] = useState(() => {
    if (initialIsMovie) return 0;
    return Number(episodeNumber || initialEpisode || 1);
  });

  const [episodesMeta, setEpisodesMeta] = useState([]);
  const [servers, setServers] = useState([]);
  const [activeServer, setActiveServer] = useState(null);
  const [sourceSwitchNonce, setSourceSwitchNonce] = useState(0);
  const [captions, setCaptions] = useState([]);
  const [language, setLanguage] = useState('sub');
  const [dubAvailable, setDubAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);
  const [streamHint, setStreamHint] = useState(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const playerWrapperRef = useRef(null);
  const requestIdRef = useRef(0);
  const failedStageRef = useRef(null);
  const retryForceRefreshRef = useRef(false);
  const userSelectedSeasonRef = useRef(false);
  const lastResolvedParamsRef = useRef(null);

  const isMovie = useMemo(() => {
    if (resolvedEntry?.isMovie) return true;
    if (seasons.length === 1 && Number(seasons[0]?.se) === 0 && Number(seasons[0]?.maxEp) === 0) {
      return true;
    }
    return String(anime?.format || '').toUpperCase() === 'MOVIE' || Number(anime?.subjectType) === 1;
  }, [anime, seasons, resolvedEntry]);

  const maxEpisodes = useMemo(() => {
    if (isMovie) return 1;
    const seasonEntry = seasons.find((s) => Number(s.se) === Number(currentSeason));
    if (seasonEntry?.maxEp) return Math.max(Number(seasonEntry.maxEp), 1);
    const epCount = Number(anime?.episodes);
    return !Number.isNaN(epCount) && epCount > 0 ? Math.min(epCount, 500) : 24;
  }, [anime, seasons, currentSeason, isMovie]);

  // Fetch episode titles (AnimeDoc seasons + Tenrai episodes) when detailPath or season changes
  useEffect(() => {
    const targetDetailPath = resolvedEntry?.detailPath || anime?.detailPath;
    if (!targetDetailPath && !anime?.mal_id && !anime?.idMal && !anime?.episodes) {
      return undefined;
    }

    const controller = new AbortController();
    getEpisodesForAnime({
      detailPath: targetDetailPath,
      malId: anime?.mal_id || anime?.idMal,
      se: currentSeason || 1,
      fallbackCount: anime?.episodes,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && Array.isArray(res?.episodes)) {
          setEpisodesMeta(res.episodes);
          if (res.seasons?.length) {
            setSeasons(res.seasons);
          }
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [resolvedEntry?.detailPath, anime?.detailPath, anime?.mal_id, anime?.idMal, anime?.episodes, currentSeason]);

  // Resolve AnimeDoc entry once and fetch episode media sources on season/episode/audio/retry changes
  useEffect(() => {
    const last = lastResolvedParamsRef.current;
    if (
      last &&
      last.se === currentSeason &&
      last.ep === currentEpisode &&
      last.language === language &&
      last.reloadNonce === reloadNonce
    ) {
      return undefined;
    }

    const controller = new AbortController();
    const reqId = ++requestIdRef.current;

    const isRetry = retryForceRefreshRef.current;
    retryForceRefreshRef.current = false;
    const prevFailedStage = failedStageRef.current;

    const fetchStreams = async () => {
      setLoading(true);
      setErrorInfo(null);
      setStreamHint(null);
      setServers([]);
      setActiveServer(null);
      setCaptions([]);

      try {
        const result = await resolveAndFetchAnimeDocStream({
          anime: typeof anime === 'object' && anime ? anime : { title: resolvedTitle },
          resolvedEntry: resolvedEntryRef.current,
          se: initialIsMovie ? 0 : userSelectedSeasonRef.current ? currentSeason : undefined,
          ep: initialIsMovie ? 0 : currentEpisode,
          language,
          forceRefresh: isRetry,
          failedStage: isRetry ? prevFailedStage : null,
          signal: controller.signal,
        });

        if (controller.signal.aborted || reqId !== requestIdRef.current) return;

        failedStageRef.current = null;
        if (result.resolvedEntry) {
          resolvedEntryRef.current = result.resolvedEntry;
          setResolvedEntry(result.resolvedEntry);
        }

        if (result.seasons?.length) {
          setSeasons(result.seasons);
        }

        const syncedSe = result.isMovie
          ? 0
          : Number(result.resolved?.se || currentSeason);
        const syncedEp = result.isMovie ? 0 : currentEpisode;

        lastResolvedParamsRef.current = {
          se: syncedSe,
          ep: syncedEp,
          language,
          reloadNonce,
        };

        if (
          !userSelectedSeasonRef.current &&
          !result.isMovie &&
          result.resolved?.se &&
          Number(result.resolved.se) !== Number(currentSeason)
        ) {
          userSelectedSeasonRef.current = true;
          setCurrentSeason(Number(result.resolved.se));
        } else if (result.isMovie && (currentEpisode !== 0 || currentSeason !== 0)) {
          setCurrentSeason(0);
          setCurrentEpisode(0);
        }

        setDubAvailable(Boolean(result.dubAvailable));
        setCaptions(Array.isArray(result.captions) ? result.captions : []);

        const loadedServers = Array.isArray(result.sources) ? result.sources : [];
        setServers(loadedServers);
        setActiveServer(loadedServers[0] || null);
        setSourceSwitchNonce((n) => n + 1);

        if (!result.playable || loadedServers.length === 0) {
          failedStageRef.current = 'sources';
          setErrorInfo({
            title: 'No Streaming Sources Available',
            message:
              result.hint ||
              'AnimeDoc did not return any unlocked playable video URLs for this episode.',
            code: 'no_sources',
            stage: 'sources',
            retryable: true,
          });
        } else if (language === 'dub' && !result.dubAvailable) {
          setStreamHint('English dub is not available on AnimeDoc for this title.');
        }
      } catch (err) {
        if (controller.signal.aborted || reqId !== requestIdRef.current) return;
        console.error('VideoModal: Error loading AnimeDoc media sources', err);
        setServers([]);
        setActiveServer(null);
        setCaptions([]);

        if (err instanceof AnimeDocPipelineError) {
          failedStageRef.current = err.stage;
          setErrorInfo({
            title: err.title,
            message: err.message,
            code: err.code,
            stage: err.stage,
            retryable: err.retryable,
            availableModes: err.availableModes,
          });
        } else {
          failedStageRef.current = 'sources';
          setErrorInfo({
            title: 'No Streaming Sources Available',
            message: err?.message || 'Failed to load media sources from AnimeDoc.',
            code: 'unknown_error',
            stage: 'sources',
            retryable: true,
          });
        }
      } finally {
        if (!controller.signal.aborted && reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    };

    fetchStreams();
    return () => controller.abort();
  }, [anime, resolvedTitle, initialIsMovie, currentSeason, currentEpisode, language, reloadNonce]);

  const handleRetry = useCallback(() => {
    lastResolvedParamsRef.current = null;
    retryForceRefreshRef.current = true;
    setReloadNonce((n) => n + 1);
  }, []);

  const handleRefreshSources = useCallback(() => {
    lastResolvedParamsRef.current = null;
    failedStageRef.current = 'sources';
    retryForceRefreshRef.current = true;
    setReloadNonce((n) => n + 1);
  }, []);

  const handleLanguageChange = useCallback((newLang) => {
    setLanguage(newLang);
  }, []);

  const handleSelectServer = useCallback((server) => {
    setActiveServer(server);
    setSourceSwitchNonce((n) => n + 1);
  }, []);

  const handleCycleNextServer = useCallback(() => {
    if (servers.length <= 1) return;
    const currentIndex = servers.findIndex((s) => s.url === activeServer?.url);
    const nextIndex = (currentIndex + 1) % servers.length;
    setActiveServer(servers[nextIndex]);
    setSourceSwitchNonce((n) => n + 1);
  }, [servers, activeServer]);

  const handlePrevEp = useCallback(() => {
    if (!isMovie && currentEpisode > 1) {
      setCurrentEpisode((prev) => prev - 1);
    }
  }, [isMovie, currentEpisode]);

  const handleNextEp = useCallback(() => {
    if (!isMovie && currentEpisode < maxEpisodes) {
      setCurrentEpisode((prev) => prev + 1);
    }
  }, [isMovie, currentEpisode, maxEpisodes]);

  const handleToggleFullscreen = () => {
    if (!playerWrapperRef.current) return;
    if (!document.fullscreenElement) {
      playerWrapperRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'ArrowLeft') handlePrevEp();
      if (e.key === 'ArrowRight') handleNextEp();
    };
    window.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [onClose, handlePrevEp, handleNextEp]);

  const currentEpMeta = episodesMeta.find((e) => Number(e.num) === Number(currentEpisode));
  const trailerYoutubeId = anime?.trailer?.youtube_id;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-md p-2 sm:p-4 md:p-6 animate-fadeIn"
      onClick={onClose}
    >
      <div
        ref={playerWrapperRef}
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col w-full max-w-5xl overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-[0_0_80px_rgba(0,0,0,0.9)]"
        style={{ maxHeight: '92vh' }}
      >
        {/* ── Top Header Navigation ─────────────────────────────────── */}
        <header className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/90 px-4 py-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600/20 text-red-500 border border-red-500/30 shrink-0">
              <Film size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate max-w-xs sm:max-w-md">
                {resolvedTitle}
              </h2>
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="font-semibold text-red-400">
                  {isMovie
                    ? 'Movie'
                    : `Episode ${currentEpisode}${currentEpMeta?.title && currentEpMeta.title !== `Episode ${currentEpisode}` ? ` — ${currentEpMeta.title}` : ''}`}
                </span>
                <span>•</span>
                <span className="uppercase font-medium text-zinc-300">{language}</span>
                {activeServer && (
                  <>
                    <span>•</span>
                    <span className="text-zinc-500 truncate max-w-[140px]">{activeServer.name}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Season & Episode Selector + Modal Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {!isMovie && seasons.filter((s) => Number(s.se) >= 1).length > 1 && (
              <select
                value={currentSeason}
                onChange={(e) => {
                  userSelectedSeasonRef.current = true;
                  setCurrentSeason(Number(e.target.value));
                  setCurrentEpisode(1);
                }}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs font-bold text-white outline-none hover:border-red-500 transition cursor-pointer"
                aria-label="Select Season"
              >
                {seasons
                  .filter((s) => Number(s.se) >= 1)
                  .map((s) => (
                    <option key={s.se} value={s.se} className="bg-zinc-900 text-white">
                      S{s.se}
                    </option>
                  ))}
              </select>
            )}

            {!isMovie && (
              <>
                <button
                  onClick={handlePrevEp}
                  disabled={currentEpisode <= 1}
                  className={`p-1.5 rounded-lg border text-xs transition ${
                    currentEpisode <= 1
                      ? 'border-zinc-800 text-zinc-600 cursor-not-allowed'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-white hover:text-white'
                  }`}
                  title="Previous Episode (Left Arrow)"
                  aria-label="Previous Episode"
                >
                  <ChevronLeft size={16} />
                </button>

                <select
                  value={currentEpisode}
                  onChange={(e) => setCurrentEpisode(Number(e.target.value))}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-bold text-white outline-none hover:border-red-500 transition cursor-pointer"
                  aria-label="Select Episode"
                >
                  {Array.from({ length: maxEpisodes }, (_, i) => i + 1).map((ep) => (
                    <option key={ep} value={ep} className="bg-zinc-900 text-white">
                      Ep {ep}
                    </option>
                  ))}
                </select>

                <button
                  onClick={handleNextEp}
                  disabled={currentEpisode >= maxEpisodes}
                  className={`p-1.5 rounded-lg border text-xs transition ${
                    currentEpisode >= maxEpisodes
                      ? 'border-zinc-800 text-zinc-600 cursor-not-allowed'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-white hover:text-white'
                  }`}
                  title="Next Episode (Right Arrow)"
                  aria-label="Next Episode"
                >
                  <ChevronRight size={16} />
                </button>
              </>
            )}

            <button
              onClick={handleToggleFullscreen}
              className="hidden sm:flex p-1.5 rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-400 hover:border-zinc-500 hover:text-white transition"
              title="Toggle Fullscreen"
              aria-label="Fullscreen"
            >
              <Maximize2 size={16} />
            </button>

            <button
              onClick={onClose}
              className="ml-1 p-1.5 rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-red-600 hover:bg-red-600 hover:text-white transition"
              aria-label="Close Stream Player"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* ── Video Player Viewport ──────────────────────────────────── */}
        <div className="relative w-full bg-black">
          {loading ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-zinc-950/95 text-white">
              <div className="h-12 w-12 animate-spin rounded-full border-4 border-red-600 border-t-transparent shadow-lg" />
              <div className="text-center">
                <p className="text-sm font-bold text-white">
                  {resolvedEntry ? 'Fetching AnimeDoc media sources...' : 'Searching AnimeDoc catalog...'}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {resolvedEntry
                    ? 'Resolving playable video streams & subtitle tracks'
                    : `Matching "${resolvedTitle}" on AnimeDoc`}
                </p>
              </div>
            </div>
          ) : activeServer?.url ? (
            <VideoPlayer
              sources={servers}
              activeSource={activeServer}
              captions={captions}
              title={`${resolvedTitle} - ${isMovie ? 'Movie' : `Episode ${currentEpisode}`}`}
              poster={anime?.backdrop || anime?.poster}
              sourceSwitchNonce={sourceSwitchNonce}
              onSourceChange={handleSelectServer}
              onRefreshSources={handleRefreshSources}
              onAllSourcesFailed={(msg) => {
                failedStageRef.current = 'playback';
                setStreamHint(msg);
              }}
              onEnded={!isMovie && currentEpisode < maxEpisodes ? handleNextEp : undefined}
            />
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 p-6 text-center bg-zinc-950">
              <p className="text-base font-bold text-red-500">
                {errorInfo?.title || 'No Streaming Sources Available'}
              </p>
              <p className="text-xs text-zinc-400 max-w-md">
                {errorInfo?.message ||
                  streamHint ||
                  'AnimeDoc did not return any unlocked playable streams for this episode.'}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                {errorInfo?.availableModes?.includes('SUB') && (
                  <button
                    onClick={() => handleLanguageChange('sub')}
                    className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition"
                  >
                    <Globe size={13} />
                    <span>Switch to SUB</span>
                  </button>
                )}
                {errorInfo?.retryable !== false && (
                  <button
                    onClick={handleRetry}
                    className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition"
                  >
                    <RefreshCw size={14} />
                    <span>Retry</span>
                  </button>
                )}
                {trailerYoutubeId && (
                  <a
                    href={`https://www.youtube.com/watch?v=${trailerYoutubeId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-bold text-white hover:border-white transition"
                  >
                    <ExternalLink size={13} />
                    <span>Watch Official Trailer</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Non-blocking stream hint banner (e.g., dub unavailable notice or playback fallback) */}
        {!loading && activeServer?.url && streamHint && (
          <div className="border-t border-zinc-800 bg-zinc-900/80 px-4 py-1.5 text-[11px] text-amber-300">
            {streamHint}
          </div>
        )}

        {/* ── Interactive Audio & Quality/Server Controls ────────────── */}
        <div className="flex flex-col gap-3 border-t border-zinc-800/80 bg-zinc-900/95 p-3.5 sm:flex-row sm:items-center sm:justify-between shrink-0">
          {/* Sub / Dub Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider hidden sm:inline">
              Audio:
            </span>
            <button
              onClick={() => handleLanguageChange('sub')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-black transition ${
                language === 'sub'
                  ? 'bg-red-600 text-white shadow-md shadow-red-900/50'
                  : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white'
              }`}
            >
              <Globe size={13} />
              <span>SUB</span>
            </button>
            <button
              onClick={() => handleLanguageChange('dub')}
              disabled={!loading && !dubAvailable && language === 'sub' && servers.length > 0}
              title={
                !dubAvailable && !loading
                  ? 'No dub variant listed on AnimeDoc for this title'
                  : 'Switch to Dubbed Audio'
              }
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-black transition ${
                language === 'dub'
                  ? 'bg-red-600 text-white shadow-md shadow-red-900/50'
                  : !loading && !dubAvailable && servers.length > 0
                    ? 'bg-zinc-800/40 text-zinc-600 cursor-not-allowed'
                    : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white'
              }`}
            >
              <Volume2 size={13} />
              <span>DUB</span>
            </button>
          </div>

          {/* Real AnimeDoc Resolution / Source Selection Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider shrink-0 hidden sm:inline">
              Sources:
            </span>

            {!loading && servers.length === 0 && (
              <span className="text-xs text-zinc-500">None available</span>
            )}

            {servers.map((server, idx) => {
              const isActive = activeServer?.url === server.url;
              return (
                <button
                  key={`${server.id || server.name}-${idx}`}
                  onClick={() => handleSelectServer(server)}
                  title={`${server.quality}${server.audioLanguage ? ` · ${server.audioLanguage}` : ''}`}
                  className={`flex items-center gap-1.5 shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    isActive
                      ? 'bg-white text-black shadow-md shadow-white/10 ring-2 ring-white/50'
                      : 'border border-zinc-700/70 bg-zinc-800/80 text-zinc-300 hover:border-zinc-500 hover:bg-zinc-700 hover:text-white'
                  }`}
                >
                  <Server size={12} className={isActive ? 'text-red-600' : 'text-zinc-400'} />
                  <span>{server.name}</span>
                  {server.codec && (
                    <span
                      className={`rounded px-1 py-0.2 text-[9px] font-extrabold uppercase ${
                        isActive ? 'bg-black/10 text-black' : 'bg-zinc-700 text-zinc-300'
                      }`}
                    >
                      {server.codec}
                    </span>
                  )}
                </button>
              );
            })}

            {servers.length > 1 && (
              <button
                onClick={handleCycleNextServer}
                className="flex items-center gap-1 shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:border-red-500 hover:text-white transition"
                title="Switch to next source quality"
              >
                <RefreshCw size={12} />
                <span className="hidden md:inline">Next Source</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
