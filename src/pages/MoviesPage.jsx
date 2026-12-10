/**
 * MoviesPage.jsx — Dedicated Anime Movies browse page powered by AniList & Tenrai
 */
import React, { useEffect, useState, useMemo } from 'react';
import MovieRow from '../components/MovieRow';
import { useAnime } from '../context/AnimeContext';
import { fetchAniListCatalog } from '../services/anilist';
import { fetchTopAnime, searchTenraiAnime } from '../api/tenrai';
import { deduplicateAnimeList } from '../utils/animeNormalizer';

const GENRES = ['All', 'Action', 'Romance', 'Fantasy', 'Adventure', 'Drama', 'Sci-Fi'];

export default function MoviesPage() {
  const { openInfoModal, openVideoModal } = useAnime();
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [popularMovies, setPopularMovies] = useState([]);
  const [malMovies, setMalMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const aniListGenre = selectedGenre === 'All' ? undefined : selectedGenre;

    Promise.allSettled([
      fetchAniListCatalog({
        format: 'MOVIE',
        genre: aniListGenre,
        perPage: 20,
        sort: ['POPULARITY_DESC'],
        signal: controller.signal,
      }),
      selectedGenre === 'All'
        ? fetchTopAnime({
            type: 'movie',
            filter: 'bypopularity',
            limit: 18,
            signal: controller.signal,
          })
        : searchTenraiAnime({
            type: 'movie',
            genres: selectedGenre,
            order_by: 'score',
            sort: 'desc',
            limit: 18,
            signal: controller.signal,
          }).then((res) => res.items),
    ])
      .then(([alRes, trRes]) => {
        if (controller.signal.aborted) return;

        const alItems = alRes.status === 'fulfilled' ? alRes.value?.items || [] : [];
        const trItems = trRes.status === 'fulfilled' ? trRes.value || [] : [];

        setPopularMovies(deduplicateAnimeList(alItems, trItems));
        setMalMovies(deduplicateAnimeList(trItems));

        if (
          alItems.length === 0 &&
          trItems.length === 0 &&
          alRes.status === 'rejected'
        ) {
          setError(alRes.reason?.message || 'Failed to load anime movies.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [selectedGenre]);

  const heroMovie = useMemo(
    () => popularMovies[0] || malMovies[0] || null,
    [popularMovies, malMovies]
  );

  const heroImage = heroMovie?.backdrop || heroMovie?.poster || '';

  return (
    <div className="min-h-screen bg-[#141414] text-white">
      {/* Page Hero */}
      <div className="relative w-full h-[320px] sm:h-[420px] overflow-hidden bg-zinc-900">
        {heroImage && (
          <div
            className="absolute inset-0 bg-cover bg-center scale-105"
            style={{ backgroundImage: `url('${heroImage}')` }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#141414]/90 via-[#141414]/60 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-transparent to-[#141414]/30" />
        <div className="absolute bottom-8 left-6 sm:left-12 z-10">
          <p className="text-xs font-bold tracking-widest text-red-500 uppercase mb-2">Anime Cinema</p>
          <h1 className="text-4xl sm:text-5xl font-black text-white drop-shadow-lg">Movies</h1>
          <p className="mt-2 text-sm text-zinc-300 max-w-lg">
            Theatrical releases, film adaptations, and acclaimed anime feature films.
          </p>
        </div>
      </div>

      {/* Genre Filter */}
      <div className="flex gap-2 overflow-x-auto px-6 sm:px-12 py-4 scrollbar-none">
        {GENRES.map((g) => (
          <button
            key={g}
            onClick={() => setSelectedGenre(g)}
            className={`shrink-0 rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
              selectedGenre === g
                ? 'border-white bg-white text-black'
                : 'border-zinc-600 text-zinc-300 hover:border-white hover:text-white'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Content Rows */}
      <div className="space-y-2 pb-20 pt-4">
        {loading ? (
          <div className="space-y-6 px-6 sm:px-12 py-4 animate-pulse">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="space-y-3">
                <div className="h-6 w-48 rounded bg-zinc-800" />
                <div className="flex gap-3 overflow-hidden">
                  {Array.from({ length: 5 }).map((__, j) => (
                    <div key={j} className="h-[135px] min-w-[240px] rounded bg-zinc-800/70" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mx-6 sm:mx-12 rounded-xl border border-red-500/40 bg-red-950/30 p-6 text-sm text-red-200">
            {error}
          </div>
        ) : popularMovies.length === 0 && malMovies.length === 0 ? (
          <div className="mx-6 sm:mx-12 rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400">
            No anime movies found for the {selectedGenre} filter.
          </div>
        ) : (
          <>
            <MovieRow
              title={selectedGenre === 'All' ? 'Anime Movies' : `${selectedGenre} Movies`}
              movies={popularMovies}
              onInfoClick={openInfoModal}
              onPlayClick={openVideoModal}
            />
            {malMovies.length > 0 && (
              <MovieRow
                title="Top Anime Films on MyAnimeList"
                movies={malMovies}
                onInfoClick={openInfoModal}
                onPlayClick={openVideoModal}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
