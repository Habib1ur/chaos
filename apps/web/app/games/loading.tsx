import { CardGridSkeleton } from '@/components/shared/ArcadeLoading';

export default function GamesLoading() {
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12 space-y-6">
      <div className="space-y-2 arcade-skeleton">
        <div className="arcade-skeleton-block h-3 w-32 rounded-full" />
        <div className="arcade-skeleton-block h-9 w-64 max-w-full" />
      </div>
      <CardGridSkeleton count={8} cols={4} />
    </div>
  );
}
