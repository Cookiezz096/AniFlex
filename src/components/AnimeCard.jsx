import { Play, Star } from 'lucide-react';

export default function AnimeCard({ item, onSelect }) {
  const poster =
    item.images?.jpg?.large_image_url ||
    item.images?.jpg?.image_url ||
    item.poster ||
    item.coverImage?.extraLarge ||
    item.backdrop;

  const displayTitle =
    typeof item.title === 'string'
      ? item.title
      : item.title?.english || item.title?.romaji || 'Untitled Anime';

  const episodes = item.episodes ?? '?';
  const genres = (item.genres || []).slice(0, 3);
  const displayScore =
    item.malScore ||
    item.imdbScore ||
    (item.score ? (item.score > 10 ? (item.score / 10).toFixed(1) : item.score) : null);

  return (
    <button
      onClick={() => onSelect && onSelect(item)}
      className="group relative block w-full overflow-hidden rounded-xl bg-white/5 text-left transition hover:-translate-y-1 hover:ring-2 hover:ring-red-500"
    >
      {/* Poster */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
        {poster ? (
          <img
            src={poster}
            alt={displayTitle}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-zinc-800 text-xs text-zinc-500">
            No Poster
          </div>
        )}

        {/* Episode pill */}
        <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
          EP {episodes}
        </span>

        {/* Score */}
        {displayScore && (
          <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold text-yellow-400">
            <Star size={12} fill="currentColor" /> {displayScore}
          </span>
        )}

        {/* Hover play icon */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white">
            <Play size={22} fill="currentColor" />
          </span>
        </div>
      </div>

      {/* Text */}
      <div className="p-3">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white">{displayTitle}</h3>
        <div className="mt-2 flex flex-wrap gap-1">
          {genres.map((genre, idx) => {
            const label = typeof genre === 'string' ? genre : genre?.name;
            const key = typeof genre === 'string' ? `${genre}-${idx}` : genre?.mal_id || idx;
            if (!label) return null;
            return (
              <span
                key={key}
                className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-gray-300"
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>
    </button>
  );
}
