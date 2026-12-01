'use client';

import { useState } from 'react';
import {
  DOODL_LANGUAGES,
  DOODL_WORD_CATEGORIES,
  type DoodlLanguage,
  type DoodlSettings,
  type DoodlWordCategory,
} from '@chaos/shared';

const DEFAULT_SETTINGS: DoodlSettings = {
  language: 'en',
  categories: ['random'],
  rounds: 3,
  drawTime: 80,
  hintsCount: 2,
  customWords: [],
  useCustomWordsOnly: false,
  allowCustomPlayerWord: false,
};

export function DoodlLobbySettings({
  settings,
  onUpdate,
}: {
  settings?: DoodlSettings;
  onUpdate: (partial: Partial<DoodlSettings>) => void;
}) {
  const s: DoodlSettings = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  const [customDraft, setCustomDraft] = useState(s.customWords.join(', '));

  const toggleCategory = (cat: DoodlWordCategory) => {
    if (cat === 'random') {
      onUpdate({ categories: ['random'] });
      return;
    }
    const withoutRandom = s.categories.filter((c) => c !== 'random');
    const exists = withoutRandom.includes(cat);
    const next = exists
      ? withoutRandom.filter((c) => c !== cat)
      : [...withoutRandom, cat];
    onUpdate({ categories: next.length > 0 ? next : ['random'] });
  };

  const applyCustomWords = () => {
    const list = customDraft
      .split(',')
      .map((w) => w.trim())
      .filter((w) => w.length >= 2)
      .slice(0, 200);
    onUpdate({ customWords: list });
  };

  return (
    <div className="p-4 rounded-card bg-arcade-surface border border-arcade-border space-y-4">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
          Doodl Match Settings
        </span>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-mono text-[11px] text-arcade-text-secondary block">
            Language
          </span>
          <select
            value={s.language}
            onChange={(e) => onUpdate({ language: e.target.value as DoodlLanguage })}
            className="w-full px-3 py-2 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-arcade-text"
          >
            {DOODL_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-mono text-[11px] text-arcade-text-secondary block">
            Rounds
          </span>
          <select
            value={s.rounds}
            onChange={(e) => onUpdate({ rounds: Number(e.target.value) })}
            className="w-full px-3 py-2 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-arcade-text"
          >
            {[1, 2, 3, 4, 5, 6, 8].map((r) => (
              <option key={r} value={r}>
                {r} {r === 1 ? 'Round' : 'Rounds'}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-mono text-[11px] text-arcade-text-secondary block">
            Draw Time
          </span>
          <select
            value={s.drawTime}
            onChange={(e) => onUpdate({ drawTime: Number(e.target.value) })}
            className="w-full px-3 py-2 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-arcade-text"
          >
            <option value={0}>No Timer</option>
            <option value={45}>45s</option>
            <option value={60}>60s</option>
            <option value={80}>80s</option>
            <option value={100}>100s</option>
            <option value={120}>120s</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-mono text-[11px] text-arcade-text-secondary block">
            Hints per Turn
          </span>
          <select
            value={s.hintsCount}
            onChange={(e) => onUpdate({ hintsCount: Number(e.target.value) })}
            className="w-full px-3 py-2 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-arcade-text"
          >
            {[0, 1, 2, 3, 4, 5].map((h) => (
              <option key={h} value={h}>
                {h} {h === 1 ? 'Hint' : 'Hints'}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Word Categories */}
      <div className="space-y-2">
        <span className="font-mono text-[11px] text-arcade-text-secondary block">
          Word Categories
        </span>
        <div className="flex flex-wrap gap-1.5">
          {DOODL_WORD_CATEGORIES.map((cat) => {
            const active = s.categories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategory(cat)}
                className={`px-2.5 py-1 rounded-btn text-[11px] font-semibold capitalize border transition-colors ${
                  active
                    ? 'bg-arcade-orange text-arcade-bg border-arcade-orange'
                    : 'bg-arcade-bg-secondary border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Words & Toggles */}
      <div className="space-y-2.5 text-xs">
        <div className="flex flex-wrap gap-4">
          <label className="inline-flex items-center gap-2 cursor-pointer text-arcade-text-secondary">
            <input
              type="checkbox"
              checked={s.allowCustomPlayerWord}
              onChange={(e) => onUpdate({ allowCustomPlayerWord: e.target.checked })}
              className="accent-arcade-orange"
            />
            <span>Players can write their own word</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-arcade-text-secondary">
            <input
              type="checkbox"
              checked={s.useCustomWordsOnly}
              onChange={(e) => onUpdate({ useCustomWordsOnly: e.target.checked })}
              className="accent-arcade-orange"
            />
            <span>Custom words only</span>
          </label>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={customDraft}
            onChange={(e) => setCustomDraft(e.target.value)}
            placeholder="Custom words (comma separated, e.g. samosa, rickshaw, pizza)"
            className="flex-1 px-3 py-2 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-arcade-text text-xs"
          />
          <button
            type="button"
            onClick={applyCustomWords}
            className="arcade-btn-secondary px-3 py-2 text-xs shrink-0"
          >
            Save ({s.customWords.length})
          </button>
        </div>
      </div>
    </div>
  );
}
