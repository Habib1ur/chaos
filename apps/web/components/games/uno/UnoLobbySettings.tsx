'use client';

import type { UnoSettings } from '@chaos/shared';

const DEFAULT_SETTINGS: UnoSettings = {
  stackDrawCards: true,
  drawMode: 'single',
  sevenZeroRule: false,
  turnSeconds: 25,
};

export function UnoLobbySettings({
  settings,
  onUpdate,
}: {
  settings?: UnoSettings;
  onUpdate: (next: Partial<UnoSettings>) => void;
}) {
  const s: UnoSettings = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };

  return (
    <div className="space-y-4 pt-3 border-t border-arcade-border">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
          UNO House Rules
        </span>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <label className="space-y-1.5">
          <span className="text-arcade-text-secondary font-semibold block">Draw Rule</span>
          <select
            value={s.drawMode}
            onChange={(e) =>
              onUpdate({ drawMode: e.target.value as 'single' | 'until-playable' })
            }
            className="arcade-input w-full py-2 text-xs"
          >
            <option value="single">Draw 1 Card</option>
            <option value="until-playable">Draw Until Playable</option>
          </select>
        </label>

        <label className="space-y-1.5">
          <span className="text-arcade-text-secondary font-semibold block">Turn Timer</span>
          <select
            value={s.turnSeconds}
            onChange={(e) => onUpdate({ turnSeconds: Number(e.target.value) })}
            className="arcade-input w-full py-2 text-xs"
          >
            <option value={15}>15s (Blitz)</option>
            <option value={25}>25s (Classic)</option>
            <option value={40}>40s (Chill)</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-4 text-xs">
        <label className="inline-flex items-center gap-2 cursor-pointer text-arcade-text-secondary">
          <input
            type="checkbox"
            checked={s.stackDrawCards}
            onChange={(e) => onUpdate({ stackDrawCards: e.target.checked })}
            className="accent-arcade-orange"
          />
          <span>Stack +2 &amp; +4</span>
        </label>

        <label className="inline-flex items-center gap-2 cursor-pointer text-arcade-text-secondary">
          <input
            type="checkbox"
            checked={s.sevenZeroRule}
            onChange={(e) => onUpdate({ sevenZeroRule: e.target.checked })}
            className="accent-arcade-orange"
          />
          <span>7-0 Hand Swap Rule</span>
        </label>
      </div>
    </div>
  );
}
