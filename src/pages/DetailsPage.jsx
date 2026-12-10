/**
 * DetailsPage.jsx
 *
 * Dedicated anime/movie detail view.
 * Loads metadata from AniDoc (/api/v2/anime/detail/) and/or Tenrai (/v1/anime/{id}/full),
 * displays synopsis, rankings, seasons, episode list, and links to WatchPage.
 */
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Play, Plus, Check, ArrowLeft, Star } from 'lucide-react';
import { getAnimeDetails } from '../api/catalog';
import { getEpisodesForAnime } from '../api/media';
import { fetchTenraiAnimeById, fetchTenraiRecommendations } from '../api/tenrai';
import { useMyList } from '../context/MyListContext';
import { useAnime } from '../context/AnimeContext';
import { mergeAnimeRecord } from '../utils/animeNormalizer';

export default function DetailsPage() {
  const { detailPath, id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { openVideoModal } = useAnime();
  const { toggleList, isInList } = useMyList();

  const [anime, setAnime] = useState(location.state?.anime || null);
  const [episodes, setEpisodes] = useState([]);
  const [stars, setStars] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setAnime(location.state?.anime || null);
    setEpisodes([]);
    setStars([]);
    setRecommendations([]);
    setLoading(true);
    setError(null);

    const loadDetails = async () => {
      try {
        let merged = location.state?.anime || null;

        if (detailPath) {
          const adDetail = await getAnimeDetails(decodeURIComponent(detailPath), {
            signal: controller.signal,
          });
          if (adDetail?.anime) {
            merged = merged ? mergeAnimeRecord(merged, adDetail.anime) : adDetail.anime;
          }
          if (Array.isArray(adDetail?.stars)) {
            setStars(adDetail.stars);
          }
        }

        const malId = merged?.mal_id || merged?.idMal || (id && /^\d+$/.test(id) ? Number(id) : null);
        if (malId) {
          try {
            const tenraiDetail = await fetchTenraiAnimeById(malId, {
              full: true,
              signal: controller.signal,
            });
            if (tenraiDetail) {
              merged = merged ? mergeAnimeRecord(merged, tenraiDetail) : tenraiDetail;
            }
          } catch {
            // Optional Tenrai enrichment
          }

          fetchTenraiRecommendations(malId, { limit: 12, signal: controller.signal })
            .then((recs) => {
              if (!controller.signal.aborted && Array.isArray(recs)) {
                setRecommendations(recs);
              }
            })
            .catch(() => {});
        }

        if (!merged) {
          throw new Error('Title details could not be found.');
        }

        setAnime(merged);

        const epRes = await getEpisodesForAnime({
          detailPath: merged.detailPath || (detailPath ? decodeURIComponent(detailPath) : null),
          malId: merged.mal_id || merged.idMal,
          fallbackCount: merged.episodes,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setEpisodes(epRes?.episodes || []);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err?.message || 'Failed to load anime details.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadDetails();
    return () => controller.abort();
  }, [detailPath, id]);

  if (loading && !anime) {
    return (
      <div className="min-h-screen bg-[#141414] pt-28 px-6 sm:px-12">
        <div className="mx-auto max-w-5xl animate-pulse space-y-6">
          <div className="h-72 w-full rounded-2xl bg-zinc-900" />
          <div className="h-8 w-1/2 rounded bg-zinc-800" />
          <div className="h-24 w-full rounded bg-zinc-900" />
        </div>
      </div>
    );
  }

  if (error && !anime) {
    return (
      <div className="min-h-screen bg-[#141414] pt-28 px-6 sm:px-12 text-white">
        <div className="mx-auto max-w-2xl rounded-xl border border-red-500/40 bg-red-950/30 p-6 space-y-4">
          <p className="text-sm text-red-200">{error}</p>
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-800 px-4 py-2 text-xs font-bold hover:bg-zinc-700"
          >
            <ArrowLeft size={14} /> Go Back
          </button>
        </div>
      </div>
    );
  }

  const inList = anime ? isInList(anime.id) : false;
  const watchTarget = anime?.detailPath
    ? `/watch/${encodeURIComponent(anime.detailPath)}`
    : '/watch';

  return (
    <div className="min-h-screen bg-[#141414] text-white pb-24">
      {/* Backdrop Header */}
      <div className="relative h-[380px] sm:h-[460px] w-full overflow-hidden bg-zinc-950">
        {(anime?.backdrop || anime?.poster) && (
          <img
            src={anime.backdrop || anime.poster}
            alt={anime.title}
            className="h-full w-full object-cover opacity-50"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/60 to-black/30" />

        <div className="absolute bottom-8 left-6 right-6 sm:left-12 sm:right-12 mx-auto max-w-6xl flex flex-col sm:flex-row gap-6 items-end">
          {anime?.poster && (
            <img
              src={anime.poster}
              alt={anime.title}
              className="hidden sm:block w-36 md:w-44 rounded-xl border border-zinc-700/70 shadow-2xl aspect-[2/3] object-cover"
            />
          )}

          <div className="space-y-3 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              {anime?.format && (
                <span className="rounded bg-red-600 px-2 py-0.5 font-bold uppercase text-white">
                  {anime.format}
                </span>
              )}
              {anime?.year && <span>{anime.year}</span>}
              {anime?.episodes && <span>• {anime.episodes} Ep</span>}
              {anime?.malScore && (
                <span className="inline-flex items-center gap-1 text-yellow-400 font-semibold">
                  • <Star size={12} fill="currentColor" /> {anime.malScore}
                  {anime.rank ? ` (Rank #${anime.rank})` : ''}
                </span>
              )}
            </div>

            <h1 className="text-3xl sm:text-5xl font-black text-white">{anime?.title}</h1>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={`${watchTarget}?ep=1`}
                state={{ anime }}
                className="inline-flex items-center gap-2 rounded bg-white px-6 py-2.5 text-sm font-extrabold text-black hover:bg-white/85 transition"
              >
                <Play size={16} fill="currentColor" /> Watch Now
              </Link>

              <button
                onClick={() => openVideoModal(anime, 1)}
                className="inline-flex items-center gap-2 rounded border border-zinc-600 bg-zinc-900/80 px-4 py-2.5 text-sm font-bold text-white hover:border-white transition"
              >
                Quick Player
              </button>

              <button
                onClick={() => toggleList(anime)}
                className="inline-flex items-center gap-2 rounded border border-zinc-600 bg-zinc-900/80 px-4 py-2.5 text-sm font-bold text-white hover:border-white transition"
              >
                {inList ? <Check size={16} /> : <Plus size={16} />}
                <span>{inList ? 'In My List' : 'My List'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto max-w-6xl px-6 sm:px-12 pt-8 space-y-10">
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">Synopsis</h2>
          <p className="text-sm leading-relaxed text-zinc-300">{anime?.desc}</p>
          {anime?.genres?.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {anime.genres.map((g) => (
                <Link
                  key={g}
                  to={`/browse?genre=${encodeURIComponent(g)}`}
                  className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs text-zinc-300 hover:border-white hover:text-white transition"
                >
                  {g}
                </Link>
              ))}
            </div>
          )}
        </section>

        {stars.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">Cast &amp; Characters</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {stars.slice(0, 12).map((s, idx) => (
                <div key={idx} className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
                  <p className="text-xs font-bold text-white truncate">{s.name}</p>
                  {s.character && (
                    <p className="text-[11px] text-zinc-400 truncate">as {s.character}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-4">
          <h2 className="text-lg font-bold text-white">Episodes ({episodes.length})</h2>
          {episodes.length === 0 ? (
            <p className="text-sm text-zinc-400">
              No episode list was returned yet. Open Watch Now to check available streams.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {episodes.map((ep) => (
                <Link
                  key={`${ep.se}-${ep.num}`}
                  to={`${watchTarget}?se=${ep.se || 1}&ep=${ep.ep ?? ep.num}`}
                  state={{ anime }}
                  className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/80 p-3.5 hover:border-red-500 hover:bg-zinc-900 transition group"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-red-400">Episode {ep.num}</p>
                    <p className="text-sm font-semibold text-white truncate group-hover:text-red-300">
                      {ep.title}
                    </p>
                  </div>
                  <Play size={16} className="text-zinc-400 group-hover:text-white shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </section>

        {recommendations.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-white">Recommended Anime</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {recommendations.map((rec) => (
                <Link
                  key={rec.id}
                  to={`/details/${rec.mal_id}`}
                  state={{ anime: rec }}
                  className="group overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 hover:border-red-500 transition"
                >
                  <div className="aspect-[2/3] w-full overflow-hidden bg-zinc-800">
                    {rec.poster && (
                      <img
                        src={rec.poster}
                        alt={rec.title}
                        loading="lazy"
                        className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    )}
                  </div>
                  <div className="p-2.5 space-y-1">
                    <p className="text-xs font-bold text-white line-clamp-2 group-hover:text-red-300">
                      {rec.title}
                    </p>
                    {rec.votes > 0 && (
                      <p className="text-[10px] text-zinc-400">{rec.votes} MAL votes</p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
