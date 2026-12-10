/**
 * MovieRow.jsx  — Enhanced with MyList toggle button
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useMyList } from '../context/MyListContext';

const fallbackImages = [
  "https://images.unsplash.com/photo-1578632767115-351597cf2477?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80",
];

const PREVIEW_VIDEO =
  "https://cdn.plyr.io/static/demo/View_From_A_Blue_Moon_Trailer-576p.mp4";

function MovieCard({ movie, idx, onInfoClick, onPlayClick }) {
  const [hovered, setHovered] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const hoverTimerRef = useRef(null);
  const videoRef = useRef(null);
  const { toggleList, isInList } = useMyList();
  const inList = isInList(movie.id);

  const displayTitle = typeof movie.title === 'string'
    ? movie.title
    : (movie.title?.english || movie.title?.romaji || movie.title?.userPreferred || 'Untitled Anime');

  const primaryCover =
    movie.backdrop &&
    movie.backdrop !== 'https://unsplash.com' &&
    movie.backdrop.startsWith('http')
      ? movie.backdrop
      : (movie.poster || movie.coverImage?.extraLarge || movie.coverImage?.large || fallbackImages[idx % fallbackImages.length]);

  const episodeTotal = movie.episodes
    ? `${movie.episodes} Ep`
    : (movie.duration ? `${movie.duration}` : '12 Ep');

  const ratingMatch = movie.rating || (movie.score ? `${movie.score}% Match` : '96% Match');
  const maturityTag = movie.maturity || 'TV-14';
  const releaseYear = movie.year || (movie.seasonYear ? `${movie.seasonYear}` : '2026');

  const handleMouseEnter = useCallback(() => {
    setHovered(true);
    hoverTimerRef.current = setTimeout(() => setShowVideo(true), 500);
  }, []);

  const handleMouseLeave = useCallback(() => {
    setHovered(false);
    setShowVideo(false);
    clearTimeout(hoverTimerRef.current);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  }, []);

  useEffect(() => {
    if (showVideo && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  }, [showVideo]);

  useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={() => onPlayClick ? onPlayClick(movie, 1) : (onInfoClick && onInfoClick(movie))}
      className={`
        relative min-w-[240px] h-[135px] bg-zinc-900 rounded-md
        cursor-pointer shadow-md
        transition-all duration-300 ease-out will-change-transform
        ${hovered
          ? 'scale-125 z-30 shadow-2xl shadow-black/80 -mx-2'
          : 'scale-100 z-0 mx-0'}
        origin-center
      `}
      style={{ overflow: hovered ? 'visible' : 'hidden' }}
    >
      {/* ── Card Thumbnail / Video Preview ─────────────────────── */}
      <div className="relative w-full h-full overflow-hidden rounded-md rounded-b-none">
        <img
          src={primaryCover}
          alt={displayTitle}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = fallbackImages[idx % fallbackImages.length];
          }}
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            showVideo ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {showVideo && (
          <video
            ref={videoRef}
            src={PREVIEW_VIDEO}
            muted
            loop
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {!hovered && (
          <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/70 to-transparent" />
        )}
      </div>

      {/* ── Pop-out Info Drawer (below card upon hover) ───────── */}
      <div
        className={`
          absolute left-0 right-0 bg-zinc-900 border border-zinc-700/60
          rounded-b-md shadow-2xl px-3 py-3
          transition-all duration-300 ease-out
          ${hovered ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'}
        `}
        style={{ top: '100%', zIndex: 40 }}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-white text-[11px] font-bold leading-tight truncate mb-2">
          {displayTitle}
        </p>

        <div className="flex items-center justify-between mb-2">
          <div className="flex space-x-1.5">
            {/* Play */}
            <button
              onClick={() => onPlayClick && onPlayClick(movie, 1)}
              className="bg-white text-black rounded-full w-7 h-7 flex items-center justify-center text-[10px] hover:bg-red-600 hover:text-white transition shadow-sm"
              title="Play Stream"
              aria-label="Play anime episode stream"
            >
              <i className="fas fa-play translate-x-px"></i>
            </button>

            {/* Add / Remove from My List */}
            <button
              onClick={(e) => { e.stopPropagation(); toggleList(movie); }}
              className={`border rounded-full w-7 h-7 flex items-center justify-center text-[10px] transition ${
                inList
                  ? 'border-white bg-white/20 text-white'
                  : 'border-zinc-500 text-white hover:border-white'
              }`}
              title={inList ? 'Remove from My List' : 'Add to My List'}
              aria-label={inList ? 'Remove from My List' : 'Add to My List'}
            >
              <i className={`fas ${inList ? 'fa-check' : 'fa-plus'}`}></i>
            </button>

            {/* Like */}
            <button
              className="border border-zinc-500 rounded-full w-7 h-7 flex items-center justify-center text-[10px] text-white hover:border-white transition"
              title="Like"
            >
              <i className="fas fa-thumbs-up"></i>
            </button>
          </div>

          {/* More Info */}
          <button
            onClick={() => onInfoClick && onInfoClick(movie)}
            className="border border-zinc-500 rounded-full w-7 h-7 flex items-center justify-center text-[10px] text-zinc-300 hover:border-white hover:text-white transition"
            aria-label="More info"
          >
            <i className="fas fa-chevron-down"></i>
          </button>
        </div>

        {/* Badges */}
        <div className="flex items-center space-x-1.5 text-[9px] font-bold">
          <span className="text-green-400">{ratingMatch}</span>
          <span className="border border-zinc-600 px-1 text-zinc-400 rounded text-[8px]">
            {maturityTag}
          </span>
          <span className="bg-zinc-800 text-zinc-200 px-1 py-0.5 rounded text-[8px] font-medium border border-zinc-700">
            {episodeTotal}
          </span>
          <span className="ml-auto text-zinc-500">{releaseYear}</span>
        </div>
      </div>
    </div>
  );
}

export default function MovieRow({ title, movies = [], onInfoClick, onPlayClick }) {
  const rowRef = useRef(null);
  const [isScrolled, setIsScrolled] = useState(false);

  const scroll = (dir) => {
    if (!rowRef.current) return;
    const amount = rowRef.current.clientWidth * 0.75;
    rowRef.current.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  if (!movies || movies.length === 0) return null;

  return (
    <div className="relative group/row space-y-1 px-6 sm:px-12">
      <h2 className="text-lg md:text-2xl font-bold text-zinc-200 hover:text-white transition duration-300 cursor-pointer">
        {title}
      </h2>

      <div className="relative">
        {/* Left chevron */}
        {isScrolled && (
          <button
            onClick={() => scroll('left')}
            className="absolute left-0 top-0 bottom-0 z-40 w-10 bg-black/60 flex items-center justify-center text-white hover:bg-black/80 transition rounded-r opacity-0 group-hover/row:opacity-100"
            aria-label="Scroll left"
          >
            <i className="fas fa-chevron-left text-lg"></i>
          </button>
        )}

        {/* Scrollable track */}
        <div
          ref={rowRef}
          onScroll={() => setIsScrolled(rowRef.current?.scrollLeft > 10)}
          className="flex space-x-2 overflow-x-scroll scrollbar-none py-10 overflow-y-visible"
        >
          {movies.map((movie, idx) => (
            <MovieCard
              key={movie.id || idx}
              movie={movie}
              idx={idx}
              onInfoClick={onInfoClick}
              onPlayClick={onPlayClick}
            />
          ))}
        </div>

        {/* Right chevron */}
        <button
          onClick={() => scroll('right')}
          className="absolute right-0 top-0 bottom-0 z-40 w-10 bg-black/60 flex items-center justify-center text-white hover:bg-black/80 transition rounded-l opacity-0 group-hover/row:opacity-100"
          aria-label="Scroll right"
        >
          <i className="fas fa-chevron-right text-lg"></i>
        </button>
      </div>
    </div>
  );
}
