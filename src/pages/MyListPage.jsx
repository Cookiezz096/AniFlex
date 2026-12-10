/**
 * MyListPage.jsx — User's saved anime list page with full grid
 */
import React from 'react';
import { useMyList } from '../context/MyListContext';
import { useAnime } from '../context/AnimeContext';
import { Link } from 'react-router-dom';

const fallbackImages = [
  "https://images.unsplash.com/photo-1578632767115-351597cf2477?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80",
];

function ListCard({ anime, idx, onPlay, onInfo, onRemove }) {
  const [hovered, setHovered] = React.useState(false);

  const displayTitle = typeof anime.title === 'string'
    ? anime.title
    : (anime.title?.english || anime.title?.romaji || 'Untitled');

  const cover =
    anime.backdrop && anime.backdrop.startsWith('http') && anime.backdrop !== 'https://unsplash.com'
      ? anime.backdrop
      : (anime.poster || fallbackImages[idx % fallbackImages.length]);

  return (
    <div
      className="relative rounded-lg overflow-hidden bg-zinc-900 group cursor-pointer aspect-video"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Thumbnail */}
      <img
        src={cover}
        alt={displayTitle}
        onError={(e) => { e.currentTarget.src = fallbackImages[idx % fallbackImages.length]; }}
        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
      />

      {/* Bottom gradient */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

      {/* Info overlay */}
      <div className="absolute bottom-0 left-0 right-0 p-3">
        <p className="text-xs font-bold text-white truncate">{displayTitle}</p>
        <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
          <span className="text-green-400 font-bold">{anime.rating || `${anime.score}% Match`}</span>
          <span className="text-zinc-400">{anime.year}</span>
          <span className="border border-zinc-600 px-1 rounded text-zinc-400">{anime.maturity}</span>
        </div>
      </div>

      {/* Action overlay — visible on hover */}
      <div
        className={`absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 backdrop-blur-sm transition-opacity duration-200 ${
          hovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          onClick={() => onPlay(anime, 1)}
          className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-extrabold text-black hover:bg-red-600 hover:text-white transition shadow-lg"
        >
          <i className="fas fa-play text-xs"></i> Play
        </button>
        <div className="flex gap-2">
          <button
            onClick={() => onInfo(anime)}
            className="rounded-full border border-zinc-400 px-3 py-1.5 text-xs text-white hover:border-white transition"
          >
            <i className="fas fa-info-circle mr-1"></i> Info
          </button>
          <button
            onClick={() => onRemove(anime.id)}
            className="rounded-full border border-zinc-400 px-3 py-1.5 text-xs text-red-400 hover:border-red-500 hover:text-red-300 transition"
          >
            <i className="fas fa-trash mr-1"></i> Remove
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MyListPage() {
  const { myList, removeFromList } = useMyList();
  const { openInfoModal, openVideoModal } = useAnime();

  return (
    <div className="min-h-screen bg-[#141414] text-white">
      {/* Header */}
      <div className="pt-28 px-6 sm:px-12 pb-6">
        <h1 className="text-3xl sm:text-4xl font-black text-white">My List</h1>
        <p className="mt-1 text-sm text-zinc-400">
          {myList.length > 0
            ? `${myList.length} title${myList.length !== 1 ? 's' : ''} saved`
            : 'No titles saved yet'}
        </p>
      </div>

      {myList.length === 0 ? (
        /* Empty state */
        <div className="flex flex-col items-center justify-center px-6 py-24 text-center">
          <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-zinc-800">
            <i className="fas fa-bookmark text-4xl text-zinc-500"></i>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Your list is empty</h2>
          <p className="max-w-sm text-sm text-zinc-400 leading-relaxed mb-6">
            Browse anime and click the <span className="text-white font-bold">+</span> button
            on any card to save titles here for later.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-full bg-red-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-red-700 transition shadow-lg"
          >
            <i className="fas fa-compass"></i>
            Browse Anime
          </Link>
        </div>
      ) : (
        /* Grid of saved titles */
        <div className="px-6 sm:px-12 pb-24">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {myList.map((anime, idx) => (
              <ListCard
                key={anime.id}
                anime={anime}
                idx={idx}
                onPlay={openVideoModal}
                onInfo={openInfoModal}
                onRemove={removeFromList}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
