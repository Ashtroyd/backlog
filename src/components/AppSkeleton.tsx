import { OfflineBanner } from "./OfflineBanner";

/**
 * Placeholder app chrome for a cold start: sidebar or tab bar, a large
 * title and a couple of shelves of grey posters. Server-rendered, so it shows
 * before any JavaScript runs; deliberately generic, as it doesn't yet know
 * which page it's standing in for.
 */
export function AppSkeleton() {
  return (
    <div aria-hidden>
      <div className="fixed inset-y-0 left-0 hidden w-60 bg-sidebar px-3 shadow-[inset_-0.5px_0_0_var(--separator)] lg:block">
        <p className="flex h-13 items-center px-2.5 text-[1.0625rem] font-bold tracking-[-0.015em] text-ink">
          Backlog
        </p>
        <div className="h-8 rounded-field bg-fill" />
        <div className="mt-5 animate-pulse space-y-4 px-2.5 motion-reduce:animate-none">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-4 rounded bg-fill" style={{ width: `${60 + ((i * 17) % 30)}%` }} />
          ))}
        </div>
      </div>
      <div className="lg:pl-60">
        <div className="mx-auto w-full max-w-[77.5rem] px-(--gutter)">
          <OfflineBanner />
          <div className="page-header animate-pulse motion-reduce:animate-none">
            <div className="flex h-11 items-center gap-2 lg:h-9">
              <div className="h-8 w-40 rounded-lg bg-fill" />
              <div className="ml-auto h-11 w-11 rounded-full bg-fill lg:hidden" />
              <div className="h-8 w-8 rounded-full bg-fill lg:hidden" />
            </div>
          </div>
          <SkeletonShelves />
        </div>
      </div>
      <div className="fixed inset-x-[min(1rem,16px)] bottom-[calc(min(0.75rem,12px)+env(safe-area-inset-bottom))] mx-auto flex max-w-[min(27.5rem,440px)] gap-[min(0.625rem,10px)] lg:hidden">
        <div className="glass h-[min(3.875rem,62px)] flex-1 rounded-full" />
        <div className="glass h-[min(3.875rem,62px)] w-[min(3.875rem,62px)] rounded-full" />
      </div>
    </div>
  );
}

/** Shelves of grey posters — also Up Next's first-visit placeholder. */
export function SkeletonShelves({ rows = 2 }: { rows?: 1 | 2 }) {
  return (
    <div aria-hidden className="animate-pulse overflow-hidden motion-reduce:animate-none">
      {[0, 1].slice(0, rows).map((row) => (
        <div key={row} className="mt-7 lg:mt-9">
          <div className="h-5 w-28 rounded bg-fill" />
          <div className="mt-4 flex gap-3 lg:gap-5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className={`shrink-0 ${row ? "w-32" : "w-50 lg:w-46"}`}>
                <div className={`aspect-[2/3] bg-fill ${row ? "rounded-poster" : "rounded-poster-lg"}`} />
                <div className="mt-2.5 h-3.5 w-4/5 rounded bg-fill" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
