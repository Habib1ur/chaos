'use client';

import { useState } from 'react';
import {
  IMPOSTER_CATEGORIES,
  type ImposterCategoryId,
  type ImposterSettings,
  type ImposterWordDifficulty,
} from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';

const DEFAULT_SETTINGS: ImposterSettings = {
  mode: 'classic',
  clueMode: 'text',
  imposterCount: 'auto',
  clueRounds: 2,
  clueDurationSeconds: 30,
  discussionDurationSeconds: 60,
  votingDurationSeconds: 30,
  category: 'all',
  difficulty: 'mixed',
  anonymousVoting: true,
  revealEliminatedRole: true,
  finalImposterGuess: true,
  customWords: [],
};

export function ImposterLobbySettings({
  settings,
  playerCount,
}: {
  settings?: ImposterSettings;
  playerCount: number;
}) {
  const socket = getChaosSocket();
  const s: ImposterSettings = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  const [customInput, setCustomInput] = useState((s.customWords ?? []).join(', '));

  const update = (patch: Partial<ImposterSettings>) => {
    socket.emit('room:settings:update', { imposterSettings: patch });
  };

  const recommended = playerCount <= 6 ? 1 : 2;

  return (
    <div className="space-y-4 pt-3 border-t border-arcade-divider">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-purple">
          Imposter Rules &amp; Word Pack
        </span>
        <span className="font-mono text-[11px] text-arcade-text-muted">
          Recommended: {recommended} Imposter{recommended > 1 ? 's' : ''} for {playerCount} players
        </span>
      </div>

      {/* Clue Mode: Typed vs Voice */}
      <div className="space-y-2">
        <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
          Clue Mode
        </span>
        <div className="grid grid-cols-2 gap-2">
          {[
            { v: 'text' as const, label: '✍️ Typed Clues', desc: 'Players type clues on screen' },
            { v: 'voice' as const, label: '🎤 Voice Mode', desc: 'Speak clues live in voice chat' },
          ].map((m) => (
            <button
              key={m.v}
              type="button"
              onClick={() => update({ clueMode: m.v })}
              className={`p-2.5 rounded-btn border text-left transition-all ${
                s.clueMode === m.v
                  ? 'border-arcade-orange bg-arcade-orange/15 text-arcade-text'
                  : 'border-arcade-border bg-arcade-surface text-arcade-text-secondary hover:border-white/25'
              }`}
            >
              <p className="font-display font-bold text-xs sm:text-sm">{m.label}</p>
              <p className="text-[11px] text-arcade-text-muted">{m.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Mode & Imposter Count */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
            Imposters
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(['auto', 1, 2, 3] as const).map((cnt) => (
              <button
                key={String(cnt)}
                type="button"
                onClick={() => update({ imposterCount: cnt })}
                className={`px-3 py-1.5 rounded-btn font-mono text-xs font-bold border transition-colors ${
                  s.imposterCount === cnt
                    ? 'bg-arcade-orange text-arcade-bg border-arcade-orange'
                    : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                {cnt === 'auto' ? `Auto (${recommended})` : cnt}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
            Clue Rounds
          </span>
          <div className="flex flex-wrap gap-1.5">
            {([1, 2, 3] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => update({ clueRounds: r })}
                className={`px-3 py-1.5 rounded-btn font-mono text-xs font-bold border transition-colors ${
                  s.clueRounds === r
                    ? 'bg-arcade-lime text-arcade-bg border-arcade-lime'
                    : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                {r} {r === 1 ? 'Round' : 'Rounds'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Category & Difficulty */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="imposter-category"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary"
          >
            Word Category
          </label>
          <select
            id="imposter-category"
            value={s.category}
            onChange={(e) =>
              update({ category: e.target.value as ImposterCategoryId | 'all' | 'custom' })
            }
            className="arcade-input w-full text-sm"
          >
            <option value="all">🎲 All Categories (Random)</option>
            {IMPOSTER_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.label}
              </option>
            ))}
            <option value="custom">✍️ Custom Word Pack</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="imposter-difficulty"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary"
          >
            Word Difficulty
          </label>
          <select
            id="imposter-difficulty"
            value={s.difficulty}
            onChange={(e) =>
              update({ difficulty: e.target.value as ImposterWordDifficulty | 'mixed' })
            }
            className="arcade-input w-full text-sm"
          >
            <option value="mixed">Mixed (All Levels)</option>
            <option value="easy">Easy (Common)</option>
            <option value="medium">Medium (Specific)</option>
            <option value="hard">Hard (Abstract)</option>
          </select>
        </div>
      </div>

      {/* Timers */}
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <label
            htmlFor="imposter-clue-time"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary"
          >
            Clue Turn
          </label>
          <select
            id="imposter-clue-time"
            value={s.clueDurationSeconds}
            onChange={(e) =>
              update({ clueDurationSeconds: Number(e.target.value) as 20 | 30 | 45 })
            }
            className="arcade-input w-full text-sm"
          >
            <option value={20}>20 seconds</option>
            <option value={30}>30 seconds</option>
            <option value={45}>45 seconds</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="imposter-discuss-time"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary"
          >
            Discussion
          </label>
          <select
            id="imposter-discuss-time"
            value={s.discussionDurationSeconds}
            onChange={(e) =>
              update({ discussionDurationSeconds: Number(e.target.value) as 30 | 60 | 90 })
            }
            className="arcade-input w-full text-sm"
          >
            <option value={30}>30 seconds</option>
            <option value={60}>60 seconds</option>
            <option value={90}>90 seconds</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="imposter-vote-time"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary"
          >
            Voting
          </label>
          <select
            id="imposter-vote-time"
            value={s.votingDurationSeconds}
            onChange={(e) =>
              update({ votingDurationSeconds: Number(e.target.value) as 20 | 30 | 45 })
            }
            className="arcade-input w-full text-sm"
          >
            <option value={20}>20 seconds</option>
            <option value={30}>30 seconds</option>
            <option value={45}>45 seconds</option>
          </select>
        </div>
      </div>

      {/* Custom Words Input */}
      {s.category === 'custom' && (
        <div className="space-y-1.5">
          <label
            htmlFor="imposter-custom-words"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary"
          >
            Custom Words (comma-separated)
          </label>
          <div className="flex gap-2">
            <input
              id="imposter-custom-words"
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="e.g. Dhaka, Biryani, Rickshaw, Midnight"
              className="arcade-input flex-1 min-w-0 text-sm"
            />
            <button
              type="button"
              onClick={() => {
                const words = customInput
                  .split(',')
                  .map((w) => w.trim())
                  .filter(Boolean)
                  .slice(0, 100);
                update({ customWords: words });
              }}
              className="arcade-btn-secondary text-xs px-3 shrink-0"
            >
              Save ({customInput.split(',').filter((w) => w.trim()).length})
            </button>
          </div>
        </div>
      )}

      {/* Toggles */}
      <div className="flex flex-wrap gap-4 text-xs sm:text-sm font-medium text-arcade-text-secondary">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={s.anonymousVoting}
            onChange={(e) => update({ anonymousVoting: e.target.checked })}
            className="accent-arcade-orange w-4 h-4"
          />
          Anonymous voting
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={s.revealEliminatedRole}
            onChange={(e) => update({ revealEliminatedRole: e.target.checked })}
            className="accent-arcade-orange w-4 h-4"
          />
          Reveal eliminated roles
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={s.finalImposterGuess}
            onChange={(e) => update({ finalImposterGuess: e.target.checked })}
            className="accent-arcade-orange w-4 h-4"
          />
          Final Imposter guess
        </label>
      </div>
    </div>
  );
}
