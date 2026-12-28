'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

export function CountdownTimer({
  endsAt,
  totalSeconds = 45,
}: {
  endsAt: number | null;
  totalSeconds?: number;
}) {
  const [remaining, setRemaining] = useState<number>(0);

  useEffect(() => {
    if (!endsAt) {
      setRemaining(0);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setRemaining(diff);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  if (!endsAt) return null;

  const pct = Math.min(100, Math.max(0, (remaining / totalSeconds) * 100));
  const isCritical = remaining <= 5;
  const isUrgent = remaining <= 10;

  return (
    <div className="space-y-1.5 w-full">
      <div className="flex items-center justify-between text-xs font-mono font-bold">
        <span
          className={`inline-flex items-center gap-1.5 tabular-nums ${
            isCritical
              ? 'text-arcade-error motion-safe:animate-pulse'
              : isUrgent
                ? 'text-arcade-warning'
                : 'text-arcade-text-secondary'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{remaining}s left</span>
        </span>
      </div>
      <div className="h-2.5 w-full rounded-full bg-arcade-bg-secondary overflow-hidden border border-arcade-border">
        <div
          className={`h-full transition-all duration-300 ${
            isCritical
              ? 'bg-arcade-error'
              : isUrgent
                ? 'bg-arcade-warning'
                : 'bg-gradient-to-r from-arcade-orange to-arcade-purple'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
