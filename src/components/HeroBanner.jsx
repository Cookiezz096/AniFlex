import React from 'react';

const DEFAULT_BACKDROP =
  'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=1920&auto=format&fit=crop&q=80';

export default function HeroBanner({ anime, onPlayClick, onInfoClick }) {
  const displayTitle = typeof anime?.title === 'string'
    ? anime.title
    : (anime?.title?.english || anime?.title?.romaji || anime?.title?.userPreferred || 'Full Clearing Another World');

  const backdropImage =
    anime?.backdrop && anime.backdrop.startsWith('http') && anime.backdrop !== 'https://unsplash.com'
      ? anime.backdrop
      : (anime?.bannerImage || anime?.poster || DEFAULT_BACKDROP);

  const description =
    anime?.desc ||
    'A high school gamer dies and gets reincarnated in an alternate reality. With no special cheat stats, he must rely on his wits and a completely powerless goddess to clear the system dungeon arrays.';

  return (
    <div className="relative w-full h-[56vw] min-h-[440px] max-h-[820px] bg-zinc-950 overflow-hidden">
      {/* Background Image */}
      <div
        className="absolute inset-0 bg-cover bg-center transition-all duration-700"
        style={{ backgroundImage: `url('${backdropImage}')` }}
      />

      {/* Cinematic Layered Gradients */}
      <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/95 via-zinc-950/50 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-transparent to-zinc-950/20" />

      {/* Hero Content Area */}
      <div className="absolute bottom-[28%] md:bottom-[32%] left-6 sm:left-12 max-w-xl md:max-w-2xl z-10 space-y-4">
        {/* Netflix Anime Original Badge */}
        <div className="flex items-center space-x-2 text-sm font-bold text-red-500 tracking-widest uppercase">
          <span className="border-2 border-red-500 px-1 py-0.5 rounded text-[10px]">N</span>
          <span>ANIME SPOTLIGHT</span>
        </div>

        {/* Dynamic Title */}
        <h1 className="text-3xl sm:text-5xl md:text-6xl font-black text-white leading-tight tracking-tight drop-shadow-lg">
          {displayTitle}
        </h1>

        {/* Dynamic Description */}
        <p className="text-xs sm:text-sm md:text-base text-zinc-300 drop-shadow-md line-clamp-3 sm:line-clamp-4 leading-relaxed">
          {description}
        </p>

        {/* Action Buttons: Play Stream & More Info */}
        <div className="flex items-center space-x-3 pt-2">
          {/* Play Stream Button */}
          <button
            onClick={() => onPlayClick && onPlayClick(anime, 1)}
            className="bg-white hover:bg-white/80 text-black font-extrabold px-6 sm:px-8 py-2 sm:py-2.5 rounded flex items-center space-x-2 transition text-base sm:text-lg shadow-lg"
            aria-label="Play anime episode"
          >
            <i className="fas fa-play"></i> <span>Play</span>
          </button>

          {/* More Info Button */}
          <button
            onClick={() => onInfoClick && onInfoClick(anime)}
            className="bg-zinc-500/40 hover:bg-zinc-500/30 text-white font-extrabold px-5 sm:px-6 py-2 sm:py-2.5 rounded flex items-center space-x-2 transition text-base sm:text-lg border border-zinc-500/20 shadow-lg backdrop-blur-sm"
            aria-label="View anime details"
          >
            <i className="fas fa-info-circle"></i> <span>More Info</span>
          </button>
        </div>
      </div>
    </div>
  );
}
