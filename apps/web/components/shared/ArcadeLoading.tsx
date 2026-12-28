export function ArcadeSpinner({
  size = 'md',
  tone = 'orange',
  label = 'Loading',
  decorative = false,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'orange' | 'current';
  label?: string;
  decorative?: boolean;
  className?: string;
}) {
  const sizeClass =
    size === 'sm'
      ? 'arcade-spinner-sm'
      : size === 'lg'
        ? 'arcade-spinner-lg'
        : 'arcade-spinner-md';
  const toneClass = tone === 'current' ? 'arcade-spinner-current' : '';

  return (
    <progress
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      className={`arcade-spinner ${sizeClass} ${toneClass} ${className}`.trim()}
    />
  );
}

export function GameStageSkeleton({ label = 'Loading game arena...' }: { label?: string }) {
  return (
    <div
      className="arcade-card arcade-skeleton p-5 sm:p-7 space-y-5"
      aria-busy="true"
    >
      <p className="sr-only" role="status">
        {label}
      </p>
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2 flex-1 min-w-0">
          <div className="arcade-skeleton-block h-3 w-24 rounded-full" />
          <div className="arcade-skeleton-block h-6 w-48 max-w-full" />
        </div>
        <div className="arcade-skeleton-block h-9 w-20 rounded-btn shrink-0" />
      </div>

      <div className="rounded-card bg-arcade-bg-secondary border border-arcade-border p-10 sm:p-14 flex flex-col items-center justify-center gap-3">
        <ArcadeSpinner size="lg" decorative />
        <p className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-text-secondary">
          {label}
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="arcade-skeleton-block h-11 rounded-btn" />
        <div className="arcade-skeleton-block h-11 rounded-btn" />
      </div>
    </div>
  );
}

export function LobbySettingsSkeleton() {
  return (
    <div
      className="arcade-card arcade-skeleton p-5 space-y-4 bg-arcade-bg-secondary"
      aria-busy="true"
    >
      <p className="sr-only" role="status">
        Loading game settings...
      </p>
      <div className="flex items-center gap-3">
        <div className="arcade-skeleton-block h-5 w-44" />
        <div className="arcade-skeleton-block h-5 w-16 rounded-full" />
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="arcade-skeleton-block h-12 rounded-btn" />
        <div className="arcade-skeleton-block h-12 rounded-btn" />
      </div>
    </div>
  );
}

export function ModalLoadingSkeleton({ label = 'Loading...' }: { label?: string }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="status"
      aria-live="polite"
    >
      <div className="arcade-card px-6 py-4 flex items-center gap-3">
        <ArcadeSpinner size="sm" decorative />
        <span className="font-display text-sm font-bold text-arcade-text">{label}</span>
      </div>
    </div>
  );
}

export function FormCardSkeleton({ fields = 3 }: { fields?: number }) {
  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="arcade-card arcade-skeleton p-6 sm:p-8 space-y-5" aria-busy="true">
        <p className="sr-only" role="status">
          Loading form...
        </p>
        <div className="space-y-2">
          <div className="arcade-skeleton-block h-3 w-28 rounded-full" />
          <div className="arcade-skeleton-block h-8 w-56 max-w-full" />
          <div className="arcade-skeleton-block h-4 w-72 max-w-full" />
        </div>

        <div className="flex items-center gap-4 p-3.5 rounded-card bg-arcade-bg-secondary border border-arcade-border">
          <div className="arcade-skeleton-block w-14 h-14 rounded-full shrink-0" />
          <div className="arcade-skeleton-block h-11 flex-1 rounded-btn" />
          <div className="arcade-skeleton-block h-11 w-11 rounded-btn shrink-0" />
        </div>

        <div className="space-y-4">
          {Array.from({ length: fields }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <div className="arcade-skeleton-block h-3.5 w-28" />
              <div className="arcade-skeleton-block h-11 w-full rounded-btn" />
            </div>
          ))}
        </div>

        <div className="arcade-skeleton-block h-12 w-full rounded-btn" />
      </div>
    </div>
  );
}

export function RoomPageSkeleton() {
  return (
    <div
      className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-6 arcade-skeleton"
      aria-busy="true"
    >
      <p className="sr-only" role="status">
        Loading room...
      </p>
      <div className="arcade-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="arcade-skeleton-block h-7 w-40" />
            <div className="arcade-skeleton-block h-9 w-28 rounded-btn" />
          </div>
          <div className="arcade-skeleton-block h-4 w-52 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <div className="arcade-skeleton-block h-10 w-20 rounded-btn" />
          <div className="arcade-skeleton-block h-10 w-24 rounded-btn" />
          <div className="arcade-skeleton-block h-10 w-10 rounded-btn" />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          <div className="arcade-card p-5 space-y-3">
            <div className="arcade-skeleton-block h-3 w-36 rounded-full" />
            <div className="arcade-skeleton-block h-7 w-56 max-w-full" />
            <div className="arcade-skeleton-block h-4 w-full" />
          </div>
          <div className="arcade-card p-5 space-y-4">
            <div className="arcade-skeleton-block h-6 w-44" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-card border border-arcade-border bg-arcade-bg-secondary flex flex-col items-center gap-2"
                >
                  <div className="arcade-skeleton-block w-14 h-14 rounded-full" />
                  <div className="arcade-skeleton-block h-4 w-20" />
                  <div className="arcade-skeleton-block h-3 w-12" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 hidden lg:block">
          <div className="arcade-card p-4 space-y-3 h-[460px]">
            <div className="arcade-skeleton-block h-5 w-28" />
            <div className="space-y-3 pt-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className="arcade-skeleton-block h-3.5 w-24" />
                  <div className="arcade-skeleton-block h-4 w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProfilePageSkeleton() {
  return (
    <div
      className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-5 arcade-skeleton"
      aria-busy="true"
    >
      <p className="sr-only" role="status">
        Loading profile...
      </p>
      <div className="arcade-card p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <div className="arcade-skeleton-block w-16 h-16 rounded-full shrink-0" />
            <div className="space-y-2 flex-1 min-w-0">
              <div className="arcade-skeleton-block h-7 w-44 max-w-full" />
              <div className="arcade-skeleton-block h-4 w-28" />
            </div>
          </div>
          <div className="arcade-skeleton-block h-9 w-20 rounded-full shrink-0" />
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-arcade-bg-secondary border border-arcade-border p-3.5 space-y-2"
            >
              <div className="arcade-skeleton-block h-6 w-12" />
              <div className="arcade-skeleton-block h-3 w-16" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-arcade-bg-secondary border border-arcade-border">
        <div className="arcade-skeleton-block h-10 rounded-xl" />
        <div className="arcade-skeleton-block h-10 rounded-xl" />
      </div>

      <div className="arcade-card p-6 space-y-3">
        <div className="arcade-skeleton-block h-6 w-36" />
        <ListRowsSkeleton count={3} />
      </div>
    </div>
  );
}

export function CardGridSkeleton({
  count = 3,
  cols = 3,
}: {
  count?: number;
  cols?: 3 | 4;
}) {
  const gridClass =
    cols === 4
      ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4'
      : 'grid sm:grid-cols-2 lg:grid-cols-3 gap-4';

  return (
    <div className={`${gridClass} arcade-skeleton`} aria-busy="true">
      <p className="sr-only" role="status">
        Loading items...
      </p>
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="arcade-card p-4 sm:p-5 space-y-3">
          <div className="arcade-skeleton-block aspect-[16/10] w-full rounded-btn" />
          <div className="arcade-skeleton-block h-5 w-3/4" />
          <div className="arcade-skeleton-block h-3.5 w-full" />
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-arcade-divider">
            <div className="arcade-skeleton-block h-3.5 w-16" />
            <div className="arcade-skeleton-block h-8 w-16 rounded-btn" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListRowsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-2.5 arcade-skeleton" aria-busy="true">
      <p className="sr-only" role="status">
        Loading list...
      </p>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="arcade-skeleton-block w-9 h-9 rounded-full shrink-0" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="arcade-skeleton-block h-3.5 w-32 max-w-full" />
              <div className="arcade-skeleton-block h-3 w-20 max-w-full" />
            </div>
          </div>
          <div className="arcade-skeleton-block h-8 w-16 rounded-btn shrink-0" />
        </div>
      ))}
    </div>
  );
}
