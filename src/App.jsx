import React from 'react';
import { Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import InfoModal from './components/InfoModal';
import VideoModal from './components/VideoModal';
import HomePage from './pages/HomePage';
import BrowsePage from './pages/BrowsePage';
import DetailsPage from './pages/DetailsPage';
import WatchPage from './pages/WatchPage';
import TVShowsPage from './pages/TVShowsPage';
import MoviesPage from './pages/MoviesPage';
import NewPopularPage from './pages/NewPopularPage';
import MyListPage from './pages/MyListPage';
import { AnimeProvider, useAnime } from './context/AnimeContext';
import { MyListProvider } from './context/MyListContext';

// ─── Root App Shell ───────────────────────────────────────────────────────────
function AniFlixApp() {
  const {
    selectedMovie,
    closeInfoModal,
    openVideoModal,
    activeVideoAnime,
    activeEpisode,
    closeVideoModal,
  } = useAnime();

  return (
    <div className="min-h-screen bg-[#141414] text-white selection:bg-red-600 selection:text-white">
      <Navbar />

      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/browse" element={<BrowsePage />} />
        <Route path="/tv-shows" element={<TVShowsPage />} />
        <Route path="/movies" element={<MoviesPage />} />
        <Route path="/new-popular" element={<NewPopularPage />} />
        <Route path="/my-list" element={<MyListPage />} />
        <Route path="/anime/:detailPath" element={<DetailsPage />} />
        <Route path="/details/:id" element={<DetailsPage />} />
        <Route path="/watch/:detailPath" element={<WatchPage />} />
        <Route path="/watch" element={<WatchPage />} />
      </Routes>

      {/* Footer */}
      <footer className="border-t border-zinc-800/60 bg-[#141414] px-6 py-12 text-zinc-500 sm:px-12">
        <div className="mx-auto max-w-5xl space-y-6">
          <p className="text-sm">Questions? Call 1-800-012-3456</p>
          <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
            <a href="#" className="hover:underline">FAQ</a>
            <a href="#" className="hover:underline">Help Center</a>
            <a href="#" className="hover:underline">Account</a>
            <a href="#" className="hover:underline">Media Center</a>
            <a href="#" className="hover:underline">Terms of Use</a>
            <a href="#" className="hover:underline">Privacy</a>
            <a href="#" className="hover:underline">Cookie Preferences</a>
            <a href="#" className="hover:underline">Contact Us</a>
          </div>
          <div className="flex flex-wrap items-center justify-between text-[11px] text-zinc-600 pt-2">
            <p>© 2026 AniFlix • Live Anime Streaming Dashboard</p>
            <p>Powered by AniDoc, AniList &amp; Tenrai (MAL) API</p>
          </div>
        </div>
      </footer>

      {/* Global Modals */}
      {selectedMovie && (
        <InfoModal
          movie={selectedMovie}
          onClose={closeInfoModal}
          onPlayClick={openVideoModal}
        />
      )}
      {activeVideoAnime && (
        <VideoModal
          key={`${activeVideoAnime?.id || activeVideoAnime?.anilistId || activeVideoAnime?.mal_id || activeVideoAnime?.detailPath || 'anime'}-${activeEpisode || 1}`}
          anime={activeVideoAnime}
          animeTitle={
            typeof activeVideoAnime?.title === 'string'
              ? activeVideoAnime.title
              : activeVideoAnime?.title?.english || activeVideoAnime?.title?.romaji || 'Anime'
          }
          episodeNumber={activeEpisode || 1}
          initialEpisode={activeEpisode || 1}
          onClose={closeVideoModal}
        />
      )}
    </div>
  );
}

// ─── Provider Tree ────────────────────────────────────────────────────────────
export default function App() {
  return (
    <AnimeProvider>
      <MyListProvider>
        <AniFlixApp />
      </MyListProvider>
    </AnimeProvider>
  );
}
