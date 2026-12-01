export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-16 rounded-2xl border border-slate-200/70 dark:border-slate-800/70 bg-slate-200/50 dark:bg-slate-800/40 animate-pulse"
        />
      ))}
    </div>
  );
}
