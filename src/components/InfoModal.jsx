import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAnime } from '../context/AnimeContext';
import { useMyList } from '../context/MyListContext';
import { getEpisodesForAnime } from '../api/media';
import { fetchTenraiAnimeById, fetchTenraiRecommendations } from '../api/tenrai';

const fallbackImages = [
  'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80',
];

const TABS = ['Episodes', 'More Like This', 'Trailers & More', 'Details'];

export default function InfoModal({ movie, onClose, onPlayClick }) {
  const [activeTab, setActiveTab] = useState(0);
  const [episodes, setEpisodes] = useState([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [recommendations, setRecommendations] = useState([]);
  const [enrichedMovie, setEnrichedMovie] = useState(movie);
  const modalRef = useRef(null);
  const { animeList } = useAnime();
  const { toggleList, isInList } = useMyList();

  useEffect(() => {
    setEnrichedMovie(movie);
    setRecommendations([]);
    setActiveTab(0);
  }, [movie]);

  // Fetch real episodes (AniDoc detail / Tenrai episodes) and optional MAL rank/score & recommendations
  useEffect(() => {
    if (!movie) return;
    const controller = new AbortController();

    setEpisodesLoading(true);
    getEpisodesForAnime({
      detailPath: movie.detailPath,
      malId: movie.mal_id || movie.idMal,
      fallbackCount: movie.episodes || (movie.format === 'MOVIE' ? 1 : 12),
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && Array.isArray(res?.episodes)) {
          setEpisodes(res.episodes);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setEpisodesLoading(false);
        }
      });

    const malId = movie.mal_id || movie.idMal;
    if (malId) {
      if (!movie.rank || !movie.malScore) {
        fetchTenraiAnimeById(malId, { full: false, signal: controller.signal })
          .then((tenraiItem) => {
            if (!controller.signal.aborted && tenraiItem) {
              setEnrichedMovie((prev) => ({
                ...prev,
                rank: prev?.rank || tenraiItem.rank,
                malScore: prev?.malScore || tenraiItem.malScore,
                malUrl: prev?.malUrl || tenraiItem.malUrl,
                trailer: prev?.trailer || tenraiItem.trailer,
              }));
            }
          })
          .catch(() => {});
      }

      fetchTenraiRecommendations(malId, { limit: 6, signal: controller.signal })
        .then((recs) => {
          if (!controller.signal.aborted && Array.isArray(recs)) {
            setRecommendations(recs);
          }
        })
        .catch(() => {});
    }

    return () => controller.abort();
  }, [movie]);

  // Related items: prefer real Tenrai recommendations, falling back to genre matches from live catalog
  const related = useMemo(() => {
    if (!movie) return [];
    const targetGenres = new Set(movie.genres || []);
    const candidates = (animeList || []).filter((m) => m.id !== movie.id);
    const genreMatches = candidates.filter((m) =>
      (m.genres || []).some((g) => targetGenres.has(g))
    );
    const pool =
      recommendations.length > 0
        ? recommendations
        : genreMatches.length >= 4
          ? genreMatches
          : candidates;

    return pool.slice(0, 6).map((m, i) => ({
      ...m,
      imgSrc:
        m.backdrop && m.backdrop.startsWith('http') && m.backdrop !== 'https://unsplash.com'
          ? m.backdrop
          : m.poster || fallbackImages[i % fallbackImages.length],
    }));
  }, [animeList, movie, recommendations]);

  // Lock body scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // Close on Escape
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  if (!movie) return null;

  const activeData = enrichedMovie || movie;
  const displayTitle =
    typeof activeData?.title === 'string'
      ? activeData.title
      : activeData?.title?.english ||
        activeData?.title?.romaji ||
        activeData?.title?.userPreferred ||
        'Untitled Anime';

  const backdropImage =
    activeData?.backdrop &&
    activeData.backdrop !== 'https://unsplash.com' &&
    activeData.backdrop.startsWith('http')
      ? activeData.backdrop
      : activeData?.poster || fallbackImages[(Number(activeData?.id) || 0) % fallbackImages.length];

  const ratingMatch =
    activeData?.rating || (activeData?.score ? `${activeData.score}% Match` : '96% Match');
  const maturityTag = activeData?.maturity || 'TV-14';
  const totalEp = activeData?.episodes
    ? `${activeData.episodes} Ep`
    : activeData?.duration || '12 Ep';
  const releaseYear = activeData?.year || '—';
  const genresStr = Array.isArray(activeData?.genres)
    ? activeData.genres.join(', ')
    : 'Anime';
  const inList = isInList(activeData.id);
  const detailsRoute = activeData.detailPath
    ? `/anime/${encodeURIComponent(activeData.detailPath)}`
    : activeData.mal_id || activeData.id
      ? `/details/${encodeURIComponent(activeData.mal_id || activeData.id)}`
      : null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="
          relative w-full max-w-3xl bg-zinc-900 rounded-2xl shadow-[0_0_80px_rgba(0,0,0,0.9)]
          overflow-y-auto overflow-x-hidden
          animate-[modalIn_0.3s_ease-out]
        "
        style={{ maxHeight: '85vh' }}
      >
        {/* ── Hero Backdrop Header ───────────────────────── */}
        <div className="relative w-full aspect-video shrink-0 overflow-hidden">
          <img
            src={backdropImage}
            alt={displayTitle}
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.src = fallbackImages[0];
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-900/80 via-transparent to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-900 via-zinc-900/20 to-transparent" />

          <button
            onClick={onClose}
            className="
              absolute top-4 right-4 w-9 h-9 rounded-full bg-zinc-900/80
              flex items-center justify-center text-white text-sm
              hover:bg-white hover:text-black transition border border-zinc-600
            "
            aria-label="Close"
          >
            <i className="fas fa-times"></i>
          </button>

          <div className="absolute bottom-6 left-6 right-6 space-y-3">
            <h2 className="text-2xl sm:text-4xl font-black text-white leading-tight drop-shadow-xl">
              {displayTitle}
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => {
                  onClose();
                  onPlayClick && onPlayClick(activeData, 1);
                }}
                className="bg-white hover:bg-white/80 text-black font-extrabold px-7 py-2 rounded flex items-center gap-2 text-sm transition shadow-lg"
              >
                <i className="fas fa-play translate-x-px"></i> Play
              </button>

              <button
                onClick={() => toggleList(activeData)}
                className={`border rounded-full w-9 h-9 flex items-center justify-center transition ${
                  inList
                    ? 'border-white bg-white/20 text-white'
                    : 'border-zinc-500 text-white hover:border-white'
                }`}
                title={inList ? 'Remove from My List' : 'Add to My List'}
                aria-label={inList ? 'Remove from My List' : 'Add to My List'}
              >
                <i className={`fas ${inList ? 'fa-check' : 'fa-plus'} text-xs`}></i>
              </button>

              {detailsRoute && (
                <Link
                  to={detailsRoute}
                  state={{ anime: activeData }}
                  onClick={onClose}
                  className="ml-auto rounded border border-zinc-600 bg-black/50 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-white hover:text-white transition"
                >
                  Full Details
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* ── Metadata Strip ──────────────────────────────────── */}
        <div className="px-6 py-4 flex flex-wrap items-center gap-3 text-sm border-b border-zinc-800">
          <span className="text-green-400 font-bold">{ratingMatch}</span>
          <span className="text-zinc-300">{releaseYear}</span>
          <span className="border border-zinc-600 px-1.5 py-0.5 text-[11px] text-zinc-400 rounded">
            {maturityTag}
          </span>
          <span className="text-zinc-400">{totalEp}</span>
          {activeData?.malScore && (
            <span className="rounded bg-yellow-500/15 px-2 py-0.5 text-xs font-semibold text-yellow-400">
              MAL ★ {activeData.malScore}
              {activeData.rank ? ` · #${activeData.rank}` : ''}
            </span>
          )}
          <span className="ml-auto px-1.5 py-0.5 border border-zinc-600 text-[10px] text-zinc-400 rounded">
            HD
          </span>
        </div>

        {/* Synopsis */}
        <div className="px-6 pt-4 pb-2">
          <p className="text-sm text-zinc-300 leading-relaxed">{activeData?.desc}</p>
        </div>

        {/* ── Tabbed Navigation ───────────────────────────────── */}
        <div className="px-6 pt-6 border-b border-zinc-700 flex gap-6 overflow-x-auto scrollbar-none">
          {TABS.map((tab, i) => (
            <button
              key={tab}
              onClick={() => setActiveTab(i)}
              className={`pb-3 text-sm font-semibold tracking-wide border-b-[3px] transition whitespace-nowrap ${
                activeTab === i
                  ? 'border-white text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* ── Tab Panels ──────────────────────────────────────── */}
        <div className="px-6 py-6 space-y-4">
          {activeTab === 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                <span className="font-semibold text-zinc-200">
                  Episodes ({episodes.length})
                </span>
              </div>

              {episodesLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="h-16 animate-pulse rounded-lg bg-zinc-800/80" />
                  ))}
                </div>
              ) : episodes.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Episode breakdown is not available for this title yet. Click Play to resolve available streams.
                </p>
              ) : (
                episodes.slice(0, 50).map((ep) => (
                  <div
                    key={`${ep.se}-${ep.num}`}
                    onClick={() => {
                      onClose();
                      onPlayClick && onPlayClick(activeData, ep.num);
                    }}
                    className="flex items-center gap-4 p-2 rounded-lg hover:bg-zinc-800/80 transition group cursor-pointer"
                    title={`Play Episode ${ep.num}`}
                  >
                    <span className="text-zinc-500 text-lg font-bold w-8 text-center shrink-0 group-hover:text-red-500 transition">
                      {ep.num}
                    </span>
                    <div className="relative w-28 h-16 shrink-0 overflow-hidden rounded bg-zinc-800">
                      <img
                        src={backdropImage}
                        alt={ep.title}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = fallbackImages[0];
                        }}
                      />
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition bg-black/60">
                        <i className="fas fa-play text-white text-xl translate-x-px"></i>
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-white text-sm font-semibold group-hover:text-red-400 transition truncate">
                          {ep.title}
                        </span>
                        {ep.filler && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300 shrink-0">
                            Filler
                          </span>
                        )}
                      </div>
                      <p className="text-zinc-400 text-xs mt-1 line-clamp-1">
                        {ep.aired
                          ? `Aired ${new Date(ep.aired).toLocaleDateString()}`
                          : `Season ${ep.se || 1} · Episode ${ep.num}`}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 1 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {related.length === 0 ? (
                <p className="col-span-full text-xs text-zinc-400">
                  No related titles loaded yet.
                </p>
              ) : (
                related.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => {
                      onClose();
                      onPlayClick && onPlayClick(r, 1);
                    }}
                    className="bg-zinc-800 rounded-lg overflow-hidden cursor-pointer hover:bg-zinc-750 transition group"
                  >
                    <div className="relative w-full aspect-video overflow-hidden">
                      <img
                        src={r.imgSrc}
                        alt={r.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        onError={(e) => {
                          e.currentTarget.src = fallbackImages[0];
                        }}
                      />
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition bg-black/40">
                        <i className="fas fa-play text-white text-2xl translate-x-px"></i>
                      </div>
                    </div>
                    <div className="p-3 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span className="text-green-400 font-bold">{r.rating}</span>
                        <span>{r.year}</span>
                      </div>
                      <p className="text-white text-xs font-semibold line-clamp-1">{r.title}</p>
                      <p className="text-zinc-400 text-[10px] line-clamp-2">{r.desc}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 2 && (
            <div className="space-y-4">
              {activeData?.trailer?.youtube_id ? (
                <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
                  <iframe
                    src={`https://www.youtube.com/embed/${activeData.trailer.youtube_id}`}
                    title={`${displayTitle} Trailer`}
                    className="h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : activeData?.previewVideoUrl ? (
                <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
                  <video
                    src={activeData.previewVideoUrl}
                    controls
                    playsInline
                    className="h-full w-full"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                  No official trailer is available for this title.
                </div>
              )}
            </div>
          )}

          {activeTab === 3 && (
            <div className="text-sm space-y-4">
              {[
                ['Title', displayTitle],
                ['Genres', genresStr],
                ['Format', activeData?.format || 'TV'],
                ['Status', activeData?.status || '—'],
                ['Episodes', totalEp],
                ['Maturity Rating', maturityTag],
                ...(activeData?.malScore
                  ? [['MyAnimeList', `★ ${activeData.malScore}${activeData.rank ? ` (Rank #${activeData.rank})` : ''}`]]
                  : []),
                ...(activeData?.country ? [['Country', activeData.country]] : []),
                ...(activeData?.subtitles ? [['Subtitles', activeData.subtitles]] : []),
                [
                  'Data Sources',
                  Array.isArray(activeData?.providers)
                    ? activeData.providers.join(', ')
                    : activeData?.sourceProvider || 'anilist',
                ],
              ].map(([label, value]) => (
                <div key={label} className="grid grid-cols-[130px_1fr] gap-2">
                  <span className="text-zinc-500 font-semibold">{label}:</span>
                  <span className="text-zinc-200">{value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes modalIn {
          from { opacity: 0; transform: scale(0.95) translateY(20px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>
    </div>
  );
}
