'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, DoorOpen, PlusCircle } from 'lucide-react';

export function QuickRoomAccess() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setError('Enter a valid 4–10 character room code.');
      return;
    }
    setError(null);
    setLoading(true);
    router.push(`/room/join?code=${cleaned}`);
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6">
      <div className="grid md:grid-cols-2 gap-4">
        {/* Start a new room */}
        <div className="arcade-card p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-btn bg-arcade-orange/15 text-arcade-orange flex items-center justify-center shrink-0">
              <PlusCircle className="w-6 h-6" />
            </div>
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-orange">
                Host Game Night
              </span>
              <h2 className="font-display font-bold text-xl text-arcade-text mt-0.5">
                Start a New Room
              </h2>
              <p className="text-sm text-arcade-text-secondary mt-1">
                Pick a game, set your intensity, and share a code or QR link with your crew.
              </p>
            </div>
          </div>
          <div>
            <Link href="/room/create" className="arcade-btn-primary w-full sm:w-auto">
              <span>Create a Room</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Join an existing room */}
        <div className="arcade-card p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-btn bg-arcade-purple/15 text-arcade-purple flex items-center justify-center shrink-0">
              <DoorOpen className="w-6 h-6" />
            </div>
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-purple">
                Got an Invite?
              </span>
              <h2 className="font-display font-bold text-xl text-arcade-text mt-0.5">
                Join an Existing Room
              </h2>
              <p className="text-sm text-arcade-text-secondary mt-1">
                Paste or type the 6-character code from your friend to jump straight in.
              </p>
            </div>
          </div>

          <form onSubmit={handleJoin} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="quick-room-code" className="sr-only">
                Room Code
              </label>
              <input
                id="quick-room-code"
                name="roomCode"
                type="text"
                maxLength={10}
                value={code}
                onChange={(e) => {
                  setError(null);
                  setCode(e.target.value.toUpperCase());
                }}
                placeholder="E.G. X7K9P2"
                className="arcade-input flex-1 font-mono font-bold tracking-[0.2em] uppercase"
              />
              <button type="submit" disabled={loading} className="arcade-btn-secondary shrink-0">
                <span>{loading ? 'Opening...' : 'Join Room'}</span>
                <ArrowRight className="w-4 h-4 text-arcade-lime" />
              </button>
            </div>
            {error && (
              <p className="text-xs font-medium text-arcade-error" role="alert">
                {error}
              </p>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
