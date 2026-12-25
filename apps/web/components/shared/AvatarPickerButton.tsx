'use client';

import { useEffect, useState } from 'react';
import { Pencil, Shuffle, X } from 'lucide-react';
import { AVATAR_PRESETS } from '@chaos/shared';
import { AvatarBadge } from './AvatarBadge';

interface Props {
  avatarId: string;
  onChange: (nextId: string) => void;
}

export function AvatarPickerButton({ avatarId, onChange }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const randomize = () => {
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    if (pick) onChange(pick.id);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Change avatar"
        aria-label="Change avatar"
        className="relative group shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-arcade-orange transition-transform hover:scale-105 cursor-pointer"
      >
        <AvatarBadge avatarId={avatarId} size="lg" />
        <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-arcade-orange text-[#101014] border-2 border-[#14141A] flex items-center justify-center shadow-md group-hover:scale-110 transition-transform">
          <Pencil className="w-3 h-3" />
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose Avatar"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#19191F] p-5 sm:p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AvatarBadge avatarId={avatarId} size="md" />
                <div>
                  <h3 className="font-display font-bold text-base text-arcade-text">
                    Choose Avatar
                  </h3>
                  <p className="text-xs text-arcade-text-muted">Tap one to equip it</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={randomize}
                  className="arcade-btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
                >
                  <Shuffle className="w-3.5 h-3.5 text-arcade-purple" />
                  <span>Random</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close avatar picker"
                  className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-arcade-text-muted hover:text-arcade-text"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              {AVATAR_PRESETS.map((a) => {
                const active = avatarId === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      onChange(a.id);
                      setOpen(false);
                    }}
                    title={a.label}
                    aria-label={a.label}
                    className={`aspect-square rounded-2xl flex items-center justify-center text-3xl transition-all cursor-pointer ${
                      active
                        ? 'ring-2 ring-arcade-orange bg-arcade-orange/15 scale-105 shadow-glow'
                        : 'bg-[#121218] border border-white/10 hover:border-white/25 hover:bg-white/5'
                    }`}
                  >
                    {a.emoji}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
