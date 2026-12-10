/**
 * BrowsePage.jsx
 *
 * Catalog browse and search view.
 * Combines anime-only AniList and Tenrai (MyAnimeList) search,
 * supports filtering, sorting, pagination, and deduplicated grid display.
 */
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, ChevronLeft, ChevronRight } from 'lucide-react';
import AnimeGrid from '../components/AnimeGrid';
import { useAnime } from '../context/AnimeContext';
import { searchTenraiAnime } from '../api/tenrai';
import { fetchAniListCatalog } from '../services/anilist';
import { deduplicateAnimeList } from '../utils/animeNormalizer';

const GENRE_OPTIONS = [
  'All',
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Mystery',
  'Romance',
  'Sci-Fi',
];

export default function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { openInfoModal } = useAnime();

  const urlQuery = searchParams.get('q') || '';
  const urlGenre = searchParams.get('genre') || 'All';
  const urlChannel = Number(searchParams.get('channel') || 2); // 2 = series, 1 = movies, 0 = all
  const urlSort = searchParams.get('sort') || 'Latest';
  const urlPage = Math.max(Number(searchParams.get('page') || 1), 1);

  const [inputValue, setInputValue] = useState(urlQuery);
  const [items, setItems] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setInputValue(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const runQuery = async () => {
      try {
        if (urlQuery.trim()) {
          const alFormat = urlChannel === 1 ? 'MOVIE' : urlChannel === 2 ? 'TV' : undefined;
          const tenraiType = urlChannel === 1 ? 'movie' : urlChannel === 2 ? 'tv' : undefined;

          const [alRes, trRes] = await Promise.allSettled([
            fetchAniListCatalog({
              search: urlQuery,
              format: alFormat,
              genre: urlGenre === 'All' ? undefined : urlGenre,
              page: urlPage,
              perPage: 18,
              signal: controller.signal,
            }),
            searchTenraiAnime({
              q: urlQuery,
              type: tenraiType,
              genres: urlGenre === 'All' ? undefined : urlGenre,
              page: urlPage,
              limit: 18,
              signal: controller.signal,
            }),
          ]);

          if (controller.signal.aborted) return;

          const alItems = alRes.status === 'fulfilled' ? alRes.value?.items || [] : [];
          const trItems = trRes.status === 'fulfilled' ? trRes.value?.items || [] : [];
          const combined = deduplicateAnimeList(alItems, trItems);
          const filtered =
            urlGenre === 'All'
              ? combined
              : combined.filter((item) =>
                  item.genres?.some((g) => g.toLowerCase() === urlGenre.toLowerCase())
                );

          setItems(filtered);
          setHasMore(Boolean(
            alRes.status === 'fulfilled' && alRes.value?.pageInfo?.hasNextPage ||
            trRes.status === 'fulfilled' && trRes.value?.pagination?.has_next_page
          ));

          if (alItems.length === 0 && trItems.length === 0 &&
              alRes.status === 'rejected' && trRes.status === 'rejected') {
            setError(alRes.reason?.message || trRes.reason?.message || 'Anime search failed.');
          }
          return;
        }

        // Browse only anime media from AniList and Tenrai.
        // MOVIE and TV here are anime formats, not live-action catalog categories.
        const alFormat = urlChannel === 1 ? 'MOVIE' : 'TV';
        const tenraiType = urlChannel === 1 ? 'movie' : 'tv';
        const alSort =
          urlSort === 'Rating'
            ? ['SCORE_DESC']
            : urlSort === 'Hottest'
              ? ['TRENDING_DESC']
              : ['START_DATE_DESC'];
        const tenraiOrderBy =
          urlSort === 'Rating'
            ? 'score'
            : urlSort === 'Hottest'
              ? 'members'
              : 'start_date';

        const [alRes, trRes] = await Promise.allSettled([
          fetchAniListCatalog({
            format: alFormat,
            genre: urlGenre === 'All' ? undefined : urlGenre,
            sort: alSort,
            page: urlPage,
            perPage: 18,
            signal: controller.signal,
          }),
          searchTenraiAnime({
            type: tenraiType,
            genres: urlGenre === 'All' ? undefined : urlGenre,
            order_by: tenraiOrderBy,
            sort: 'desc',
            page: urlPage,
            limit: 18,
            signal: controller.signal,
          }),
        ]);

        if (controller.signal.aborted) return;

        const alItems = alRes.status === 'fulfilled' ? alRes.value?.items || [] : [];
        const trItems = trRes.status === 'fulfilled' ? trRes.value?.items || [] : [];

        setItems(deduplicateAnimeList(alItems, trItems));
        setHasMore(Boolean(
          alRes.status === 'fulfilled' && alRes.value?.pageInfo?.hasNextPage ||
          trRes.status === 'fulfilled' && trRes.value?.pagination?.has_next_page
        ));

        if (alItems.length === 0 && trItems.length === 0 &&
            alRes.status === 'rejected' && trRes.status === 'rejected') {
          setError(alRes.reason?.message || trRes.reason?.message || 'Anime catalog browse failed.');
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    runQuery();
    return () => controller.abort();
  }, [urlQuery, urlGenre, urlChannel, urlSort, urlPage]);

  const updateParams = (updates) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === undefined || v === null || v === '') {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    });
    setSearchParams(next);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateParams({ q: inputValue.trim() || null, page: 1 });
  };

  return (
    <div className="min-h-screen bg-[#141414] text-white pt-24 pb-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-black text-white">
              {urlQuery ? `Search: "${urlQuery}"` : 'Browse Catalog'}
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Anime-only discovery powered by AniList and Tenrai (MyAnimeList).
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex w-full md:w-80 items-center gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search anime..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-white placeholder-zinc-500 outline-none focus:border-red-500"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition"
            >
              Search
            </button>
          </form>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center gap-3 border-y border-zinc-800 py-4">
          <div className="flex items-center gap-1.5">
            {[
              { label: 'Series', value: 2 },
              { label: 'Movies', value: 1 },
            ].map((ch) => (
              <button
                key={ch.value}
                onClick={() => updateParams({ channel: ch.value, page: 1 })}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold border transition ${
                  urlChannel === ch.value
                    ? 'border-white bg-white text-black'
                    : 'border-zinc-700 text-zinc-300 hover:border-white'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>

          {!urlQuery && (
            <select
              value={urlSort}
              onChange={(e) => updateParams({ sort: e.target.value, page: 1 })}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-red-500"
              aria-label="Sort order"
            >
              <option value="Latest">Latest</option>
              <option value="Hottest">Most Popular</option>
              <option value="Rating">Top Rated</option>
            </select>
          )}

          <div className="flex flex-wrap gap-1.5">
            {GENRE_OPTIONS.map((g) => (
              <button
                key={g}
                onClick={() => updateParams({ genre: g === 'All' ? null : g, page: 1 })}
                className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                  urlGenre === g
                    ? 'border-red-500 bg-red-600 text-white'
                    : 'border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-white'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      </div>

      <AnimeGrid
        anime={items}
        loading={loading}
        error={error}
        emptyMessage={
          urlQuery
            ? `No anime matched "${urlQuery}". Try another keyword.`
            : 'No titles matched your current filters.'
        }
        onSelect={openInfoModal}
      />

      {/* Pagination */}
      {!loading && (items.length > 0 || urlPage > 1) && (
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-4 px-4 pt-2">
          <button
            onClick={() => updateParams({ page: Math.max(1, urlPage - 1) })}
            disabled={urlPage <= 1}
            className={`inline-flex items-center gap-1 rounded-lg border px-4 py-2 text-xs font-bold transition ${
              urlPage <= 1
                ? 'border-zinc-800 text-zinc-600 cursor-not-allowed'
                : 'border-zinc-700 bg-zinc-900 text-white hover:border-white'
            }`}
          >
            <ChevronLeft size={14} /> Previous
          </button>
          <span className="text-xs text-zinc-400">Page {urlPage}</span>
          <button
            onClick={() => updateParams({ page: urlPage + 1 })}
            disabled={!hasMore}
            className={`inline-flex items-center gap-1 rounded-lg border px-4 py-2 text-xs font-bold transition ${
              !hasMore
                ? 'border-zinc-800 text-zinc-600 cursor-not-allowed'
                : 'border-zinc-700 bg-zinc-900 text-white hover:border-white'
            }`}
          >
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
