/**
 * HomePage.jsx
 *
 * Main landing/home view for the Anikai streaming dashboard.
 * Renders the HeroBanner spotlight and deduplicated catalog rows from
 * AniDoc Home Feed, AniList, and Tenrai (MyAnimeList).
 */
import React, { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import HeroBanner from '../components/HeroBanner';
import MovieRow from '../components/MovieRow';
import { useAnime } from '../context/AnimeContext';

export default function HomePage() {
  const [searchParams] = useSearchParams();
  const queryParam = searchParams.get('q');
  const [dismissedWarning, setDismissedWarning] = useState(false);

  const {
    categories,
    featuredAnime,
    loading,
    error,
    providerErrors,
    refreshTrending,
    openInfoModal,
    openVideoModal,
  } = useAnime();

  // Preserve compatibility with /?q=... searches by routing to the full Browse/Search view
  if (queryParam) {
    return <Navigate to={`/browse?q=${encodeURIComponent(queryParam)}`} replace />;
  }

  const activeProviderWarnings = Object.entries(providerErrors || {})
    .filter(([, msg]) => Boolean(msg))
    .map(([provider, msg]) => {
      if (provider === 'animedoc' && /20 requests|quota|429/i.test(msg)) {
        return 'AniDoc daily Free quota reached (resets 00:00 UTC)';
      }
      if (provider === 'tenrai' && /timed out|unreachable|failed to fetch/i.test(msg)) {
        return 'Tenrai API temporarily unavailable';
      }
      return `${provider}: ${msg}`;
    });

  return (
    <main className="relative pb-24 min-h-screen bg-[#141414]">
      {loading && categories.length === 0 ? (
        <div className="animate-pulse">
          <div className="h-[56vw] min-h-[440px] max-h-[820px] w-full bg-zinc-900" />
          <div className="space-y-8 px-6 sm:px-12 py-10">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="space-y-3">
                <div className="h-6 w-48 rounded bg-zinc-800" />
                <div className="flex gap-3 overflow-hidden">
                  {Array.from({ length: 5 }).map((__, cardIdx) => (
                    <div
                      key={cardIdx}
                      className="h-[135px] min-w-[240px] rounded-md bg-zinc-800/80"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <HeroBanner
            anime={featuredAnime}
            onPlayClick={openVideoModal}
            onInfoClick={openInfoModal}
          />

          <div className="relative z-20 -mt-16 md:-mt-28 space-y-2">
            {error && categories.length === 0 && (
              <div className="mx-6 sm:mx-12 rounded-xl border border-red-500/40 bg-red-950/40 p-6 text-sm text-red-200 flex flex-wrap items-center justify-between gap-4">
                <span>{error}</span>
                <button
                  onClick={refreshTrending}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition"
                >
                  Retry
                </button>
              </div>
            )}

            {!error && !dismissedWarning && activeProviderWarnings.length > 0 && categories.length > 0 && (
              <div className="mx-6 sm:mx-12 mb-2 flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-zinc-900/90 px-3.5 py-2 text-xs text-amber-200 backdrop-blur-sm">
                <span>
                  Secondary catalog notice: {activeProviderWarnings.join(' · ')}.
                </span>
                <button
                  onClick={() => setDismissedWarning(true)}
                  className="text-zinc-400 hover:text-white shrink-0"
                  aria-label="Dismiss notice"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {categories.map((category) => (
              <MovieRow
                key={category.id || category.title}
                title={category.title}
                movies={category.movies}
                onInfoClick={openInfoModal}
                onPlayClick={openVideoModal}
              />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
