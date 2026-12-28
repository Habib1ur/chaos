'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Ticket } from 'lucide-react';
import { ArcadeSpinner } from '@/components/shared/ArcadeLoading';

export function QuickRoomAccess() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onPageShow = () => setLoading(false);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setError('Enter a valid 4–10 character room code.');
      return;
    }
    setError(null);
    setLoading(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setLoading(false);
      resetTimerRef.current = null;
    }, 4000);
    router.push(`/room/join?code=${cleaned}`);
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-4">
      <div className="arcade-card p-4 sm:p-5 bg-arcade-bg-secondary border-2 border-arcade-purple/30 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-btn bg-arcade-orange text-arcade-bg flex items-center justify-center shrink-0 -rotate-3 shadow-glow">
            <Ticket className="w-6 h-6" />
          </div>
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-arcade-lime">
              Arcade Ticket Booth
            </p>
            <h2 className="font-display font-bold text-lg sm:text-xl text-arcade-text">
              Got a Room Code? Jump Straight In.
            </h2>
          </div>
        </div>

        <form onSubmit={handleJoin} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-xl justify-end">
          <div className="flex-1 sm:max-w-[220px]">
            <label htmlFor="quick-room-code" className="sr-only">
              Room Code
            </label>
            <input
              id="quick-room-code"
              name="roomCode"
              type="text"
              maxLength={10}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={code}
              onChange={(e) => {
                setError(null);
                setCode(e.target.value.toUpperCase());
              }}
              placeholder="CODE: X7K9P2"
              className="arcade-input w-full text-center font-mono font-extrabold tracking-[0.2em] uppercase"
            />
          </div>
          <button type="submit" disabled={loading} className="arcade-btn-secondary shrink-0">
            {loading && <ArcadeSpinner size="sm" tone="current" decorative />}
            <span>{loading ? 'Entering...' : 'Join Game'}</span>
            {!loading && <ArrowRight className="w-4 h-4 text-arcade-lime" />}
          </button>
        </form>
      </div>
      {error && (
        <p className="text-xs font-semibold text-arcade-error mt-2 text-right" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
