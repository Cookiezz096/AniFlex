/**
 * NewPopularPage.jsx — New & Popular anime page powered by AniList & Tenrai
 */
import React, { useEffect, useState } from 'react';
import MovieRow from '../components/MovieRow';
import { useAnime } from '../context/AnimeContext';
import { fetchAniListCatalog } from '../services/anilist';
import { fetchTopAnime, fetchTrendingTenrai } from '../api/tenrai';
import { deduplicateAnimeList } from '../utils/animeNormalizer';

const TABS = ['🔥 Trending', '🆕 New Releases', '📅 Coming Soon'];

export default function NewPopularPage() {
  const { animeList, openInfoModal, openVideoModal } = useAnime();
  const [activeTab, setActiveTab] = useState(0);
  const [trendingTenrai, setTrendingTenrai] = useState([]);
  const [newReleases, setNewReleases] = useState([]);
  const [upcomingItems, setUpcomingItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    Promise.allSettled([
      fetchAniListCatalog({
        status: 'RELEASING',
        sort: ['TRENDING_DESC', 'POPULARITY_DESC'],
        perPage: 20,
        signal: controller.signal,
      }),
      fetchAniListCatalog({
        status: 'NOT_YET_RELEASED',
        sort: ['POPULARITY_DESC'],
        perPage: 12,
        signal: controller.signal,
      }),
      fetchTrendingTenrai({ limit: 15, signal: controller.signal }),
      fetchTopAnime({ filter: 'airing', limit: 15, signal: controller.signal }),
      fetchTopAnime({ filter: 'upcoming', limit: 12, signal: controller.signal }),
    ])
      .then(([alAirRes, alUpRes, trTrendRes, trAirRes, trUpRes]) => {
        if (controller.signal.aborted) return;

        const alAiring = alAirRes.status === 'fulfilled' ? alAirRes.value?.items || [] : [];
        const alUpcoming = alUpRes.status === 'fulfilled' ? alUpRes.value?.items || [] : [];
        const trTrend = trTrendRes.status === 'fulfilled' ? trTrendRes.value?.items || [] : [];
        const trAiring = trAirRes.status === 'fulfilled' ? trAirRes.value || [] : [];
        const trUpcoming = trUpRes.status === 'fulfilled' ? trUpRes.value || [] : [];

        setTrendingTenrai(deduplicateAnimeList(trTrend));
        setNewReleases(deduplicateAnimeList(alAiring, trAiring));
        setUpcomingItems(
          deduplicateAnimeList(alUpcoming, trUpcoming)
        );

        if (
          trTrend.length === 0 &&
          alAiring.length === 0 &&
          alUpcoming.length === 0 &&
          alAirRes.status === 'rejected'
        ) {
          setError(alAirRes.reason?.message || 'Unable to load New & Popular titles.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  return (
    <div className="min-h-screen bg-[#141414] text-white">
      {/* Header */}
      <div className="pt-28 px-6 sm:px-12 pb-6">
        <h1 className="text-3xl sm:text-4xl font-black text-white">New &amp; Popular</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Fresh releases, live trending charts, and upcoming anime seasons.
        </p>
      </div>

      {/* Tab Bar */}
      <div className="flex gap-4 px-6 sm:px-12 border-b border-zinc-800 pb-0 mb-2 overflow-x-auto scrollbar-none">
        {TABS.map((tab, i) => (
          <button
            key={tab}
            onClick={() => setActiveTab(i)}
            className={`pb-3 text-sm font-semibold transition-colors border-b-2 whitespace-nowrap ${
              activeTab === i
                ? 'border-white text-white'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-6 px-6 sm:px-12 py-8 animate-pulse">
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
        <div className="mx-6 sm:mx-12 mt-6 rounded-xl border border-red-500/40 bg-red-950/30 p-6 text-sm text-red-200">
          {error}
        </div>
      ) : (
        <>
          {activeTab === 0 && (
            <div className="space-y-2 pb-16 pt-4">
              <MovieRow
                title="Trending Across Anime"
                movies={animeList}
                onInfoClick={openInfoModal}
                onPlayClick={openVideoModal}
              />
              <MovieRow
                title="Trending on Tenrai"
                movies={trendingTenrai}
                onInfoClick={openInfoModal}
                onPlayClick={openVideoModal}
              />
            </div>
          )}

          {activeTab === 1 && (
            <div className="space-y-2 pb-16 pt-4">
              <MovieRow
                title="Currently Airing This Season"
                movies={newReleases}
                onInfoClick={openInfoModal}
                onPlayClick={openVideoModal}
              />
            </div>
          )}

          {activeTab === 2 && (
            <section className="px-6 sm:px-12 pb-20 pt-6">
              <h2 className="text-xl font-bold text-white mb-4">📅 Upcoming Anime</h2>
              {upcomingItems.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400">
                  No upcoming titles returned right now.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {upcomingItems.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => openInfoModal(item)}
                      className="rounded-lg border border-zinc-700/60 bg-zinc-900 p-5 hover:border-zinc-500 transition cursor-pointer"
                    >
                      <span className="inline-block mb-2 rounded bg-red-600/20 px-2 py-0.5 text-[10px] font-bold text-red-400 uppercase tracking-widest">
                        {item.releaseDate || item.year || 'Upcoming'}
                      </span>
                      <h3 className="text-sm font-bold text-white mb-1">{item.title}</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed line-clamp-3">
                        {item.desc}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
