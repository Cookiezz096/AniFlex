import AnimeCard from './AnimeCard';

export default function AnimeGrid({
  title,
  anime = [],
  loading = false,
  error = null,
  emptyMessage = 'No anime titles matched your current selection.',
  onSelect,
}) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {title && <h2 className="mb-5 text-xl font-bold text-white sm:text-2xl">{title}</h2>}

      {error && (
        <p className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
          Failed to load catalog: {error}
        </p>
      )}

      {!loading && !error && anime.length === 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400">
          {emptyMessage}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {loading &&
          Array.from({ length: 12 }).map((_, index) => (
            <div key={index} className="animate-pulse overflow-hidden rounded-xl bg-white/5">
              <div className="aspect-[2/3] bg-white/10" />
              <div className="space-y-2 p-3">
                <div className="h-3 w-3/4 rounded bg-white/10" />
                <div className="h-3 w-1/2 rounded bg-white/10" />
              </div>
            </div>
          ))}

        {!loading &&
          anime.map((item, idx) => (
            <AnimeCard
              key={item.id || item.mal_id || item.subjectId || idx}
              item={item}
              onSelect={onSelect}
            />
          ))}
      </div>
    </section>
  );
}
