import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { fetchTrendingAnime, buildAnimeCategories } from '../services/anilist';
import { fetchTopAnime, fetchTrendingTenrai } from '../api/tenrai';
import { deduplicateAnimeList } from '../utils/animeNormalizer';

const AnimeContext = createContext(null);

export function AnimeProvider({ children }) {
  const [animeList, setAnimeList] = useState([]);
  const [categories, setCategories] = useState([]);
  const [featuredAnime, setFeaturedAnime] = useState(null);
  const [tenraiTop, setTenraiTop] = useState([]);
  // Kept as empty compatibility values for components that still consume these fields.
  const [aniDocBanners] = useState([]);
  const [aniDocRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [providerErrors, setProviderErrors] = useState({
    anilist: null,
    tenrai: null,
    animedoc: null,
  });

  const [selectedMovie, setSelectedMovie] = useState(null);
  const [activeVideoAnime, setActiveVideoAnime] = useState(null);
  const [activeEpisode, setActiveEpisode] = useState(1);

  // Anime discovery is intentionally limited to anime-only providers.
  // AnimeDoc is reserved for title resolution and video streaming.
  const loadAnime = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    setProviderErrors({ anilist: null, tenrai: null, animedoc: null });

    let anilistItems = [];
    let tenraiItems = [];

    const syncState = () => {
      const combinedCatalog = deduplicateAnimeList(anilistItems, tenraiItems);
      setAnimeList(combinedCatalog);

      const nextCategories = [];
      if (anilistItems.length > 0) {
        const enrichedAniList = anilistItems.map((item) =>
          combinedCatalog.find((candidate) => candidate.anilistId === item.anilistId) || item
        );
        nextCategories.push(...buildAnimeCategories(enrichedAniList));
      }

      if (tenraiItems.length > 0) {
        nextCategories.push({
          title: 'MyAnimeList Top Ranked',
          movies: deduplicateAnimeList(tenraiItems).slice(0, 15),
          provider: 'tenrai',
        });
      }

      setCategories(nextCategories);
      // Never select a mixed-media AnimeDoc homepage banner as the spotlight.
      setFeaturedAnime(anilistItems[0] || tenraiItems[0] || combinedCatalog[0] || null);
    };

    const anilistPromise = fetchTrendingAnime({ forceRefresh, perPage: 20 })
      .then((data) => {
        anilistItems = Array.isArray(data) ? data : [];
        syncState();
        return { ok: anilistItems.length > 0 };
      })
      .catch((err) => {
        setProviderErrors((prev) => ({
          ...prev,
          anilist: err?.message || 'AniList request failed',
        }));
        return { ok: false };
      });

    const tenraiPromise = Promise.allSettled([
      fetchTopAnime({ limit: 15, filter: 'bypopularity', forceRefresh }),
      fetchTrendingTenrai({ limit: 10, forceRefresh }),
    ])
      .then(([topRes, trendRes]) => {
        const topData = topRes.status === 'fulfilled' ? topRes.value || [] : [];
        const trendData = trendRes.status === 'fulfilled' ? trendRes.value?.items || [] : [];
        tenraiItems = deduplicateAnimeList(topData, trendData);
        if (tenraiItems.length === 0) {
          const reason =
            topRes.status === 'rejected'
              ? topRes.reason
              : trendRes.status === 'rejected'
                ? trendRes.reason
                : new Error('Tenrai returned empty results');
          throw reason;
        }
        setTenraiTop(tenraiItems);
        syncState();
        return { ok: true };
      })
      .catch((err) => {
        setTenraiTop([]);
        setProviderErrors((prev) => ({
          ...prev,
          tenrai: err?.message || 'Tenrai request failed',
        }));
        return { ok: false };
      });

    const results = await Promise.all([anilistPromise, tenraiPromise]);
    if (results.every((result) => !result.ok)) {
      setError('Unable to load anime catalogs from AniList or Tenrai.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAnime(false);
  }, [loadAnime]);

  const openInfoModal = useCallback((movie) => setSelectedMovie(movie), []);
  const closeInfoModal = useCallback(() => setSelectedMovie(null), []);

  const openVideoModal = useCallback((movie, episode = 1) => {
    setActiveVideoAnime(movie);
    setActiveEpisode(Number(episode) || 1);
  }, []);

  const closeVideoModal = useCallback(() => setActiveVideoAnime(null), []);

  const value = {
    animeList,
    categories,
    featuredAnime,
    tenraiTop,
    aniDocBanners,
    aniDocRows,
    loading,
    error,
    providerErrors,
    refreshTrending: () => loadAnime(true),
    selectedMovie,
    openInfoModal,
    closeInfoModal,
    activeVideoAnime,
    activeEpisode,
    setActiveEpisode,
    openVideoModal,
    closeVideoModal,
  };

  return <AnimeContext.Provider value={value}>{children}</AnimeContext.Provider>;
}

export function useAnime() {
  const context = useContext(AnimeContext);
  if (!context) {
    throw new Error('useAnime must be used within an AnimeProvider');
  }
  return context;
}
