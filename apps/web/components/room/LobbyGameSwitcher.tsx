'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Gamepad2,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  GAME_CATALOG,
  type GameCatalogItem,
  type GameId,
} from '@chaos/shared';
import { GameArtwork } from '@/components/shared/GameArtwork';

type GameGroupKey = 'party' | 'board' | 'quick';
type TabKey = 'all' | GameGroupKey;

const GAME_GROUP_BY_ID: Record<GameId, GameGroupKey> = {
  // Party & Social (10)
  imposter: 'party',
  doodl: 'party',
  'truth-dare': 'party',
  'kings-game': 'party',
  'who-said-that': 'party',
  'most-likely-to': 'party',
  'never-have-i-ever': 'party',
  'would-you-rather': 'party',
  'hot-takes': 'party',
  'two-truths-lie': 'party',
  // Board & Cards (9)
  uno: 'board',
  ludo: 'board',
  chess: 'board',
  checkers: 'board',
  battleship: 'board',
  'connect-4': 'board',
  'dots-and-boxes': 'board',
  'tic-tac-toe': 'board',
  'memory-match': 'board',
  // Quick & Fun (5)
  'rock-paper-scissors': 'quick',
  hangman: 'quick',
  'quick-quiz': 'quick',
  'random-wheel': 'quick',
  'custom-polls': 'quick',
};

const GROUP_LABELS: Record<GameGroupKey, string> = {
  party: 'Party & Social',
  board: 'Board & Cards',
  quick: 'Quick & Fun',
};

function getSquadFit(game: GameCatalogItem, playerCount: number) {
  if (playerCount < game.minPlayers) {
    return { ok: false, label: `Need ${game.minPlayers}+` };
  }
  if (playerCount > game.maxPlayers) {
    return { ok: false, label: `Max ${game.maxPlayers}p` };
  }
  return { ok: true, label: 'Ready' };
}

export function LobbyGameSwitcher({
  selectedGame,
  playerCount,
  onSelect,
}: {
  selectedGame: GameId;
  playerCount: number;
  onSelect: (gameId: GameId) => void;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [query, setQuery] = useState('');
  const [fitsOnly, setFitsOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const selectedMeta = useMemo(
    () => GAME_CATALOG.find((g) => g.id === selectedGame) ?? GAME_CATALOG[0]!,
    [selectedGame]
  );

  const counts = useMemo(() => {
    const res = { all: GAME_CATALOG.length, party: 0, board: 0, quick: 0, fits: 0 };
    for (const g of GAME_CATALOG) {
      res[GAME_GROUP_BY_ID[g.id]] += 1;
      if (playerCount >= g.minPlayers && playerCount <= g.maxPlayers) res.fits += 1;
    }
    return res;
  }, [playerCount]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAME_CATALOG.filter((g) => {
      if (activeTab !== 'all' && GAME_GROUP_BY_ID[g.id] !== activeTab) return false;
      if (fitsOnly && (playerCount < g.minPlayers || playerCount > g.maxPlayers)) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        GROUP_LABELS[GAME_GROUP_BY_ID[g.id]].toLowerCase().includes(q)
      );
    });
  }, [activeTab, query, fitsOnly, playerCount]);

  const isCollapsedEligible = activeTab === 'all' && !query.trim() && !fitsOnly;
  const visibleGames = useMemo(() => {
    if (!isCollapsedEligible || expanded || filtered.length <= 8) {
      return filtered;
    }
    const topEight = filtered.slice(0, 8);
    if (!topEight.some((g) => g.id === selectedGame)) {
      const activeItem = filtered.find((g) => g.id === selectedGame);
      if (activeItem) {
        return [activeItem, ...filtered.slice(0, 7)];
      }
    }
    return topEight;
  }, [filtered, isCollapsedEligible, expanded, selectedGame]);

  const clearFilters = () => {
    setActiveTab('all');
    setQuery('');
    setFitsOnly(false);
  };

  return (
    <div className="arcade-card p-5 sm:p-6 space-y-4 bg-arcade-bg-secondary">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-lg sm:text-xl font-display font-bold text-arcade-text">
            <Gamepad2 className="w-5 h-5 sm:w-6 sm:h-6 text-arcade-orange" />
            <span>Switch Game</span>
          </div>
          <span className="arcade-pill inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-arcade-orange/15 border border-arcade-orange/40 font-mono text-xs font-bold text-arcade-orange">
            <Check className="w-3 h-3" />
            Locked in: {selectedMeta.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFitsOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-btn font-mono text-xs tabular-nums font-bold border inline-flex items-center gap-1.5 transition-colors ${
              fitsOnly
                ? 'bg-arcade-lime text-arcade-bg border-arcade-lime'
                : 'bg-arcade-surface border-arcade-border text-arcade-lime hover:border-arcade-lime/60'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Fits Squad ({playerCount})</span>
          </button>

          <search className="relative flex-1 sm:flex-none sm:w-52">
            <Search className="w-3.5 h-3.5 text-arcade-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search games in lobby"
              enterKeyHint="search"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${GAME_CATALOG.length} games...`}
              className="arcade-input w-full py-1.5 pl-8 pr-7 text-base sm:text-xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-arcade-text-muted hover:text-arcade-text"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </search>
        </div>
      </div>

      {/* Category Tabs */}
      <div
        role="tablist"
        aria-label="Filter lobby games by category"
        className="flex flex-wrap items-center gap-1.5"
      >
        {(
          [
            { key: 'all', label: `All (${counts.all})` },
            { key: 'party', label: `Party & Social (${counts.party})` },
            { key: 'board', label: `Board & Cards (${counts.board})` },
            { key: 'quick', label: `Quick & Fun (${counts.quick})` },
          ] as const
        ).map((t) => {
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.key)}
              className={`px-3 py-1.5 rounded-btn font-mono text-xs tabular-nums font-bold border transition-colors ${
                active
                  ? 'bg-arcade-orange text-arcade-bg border-arcade-orange'
                  : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary hover:text-arcade-text hover:border-white/25'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Cartridge Grid */}
      {visibleGames.length === 0 ? (
        <div className="p-8 rounded-card bg-arcade-surface border border-arcade-border text-center space-y-3">
          <p className="font-display font-bold text-base text-arcade-text">
            No matching games found
          </p>
          <p className="text-xs text-arcade-text-secondary">
            Try another search query or turn off the &ldquo;Fits Squad&rdquo; filter.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="arcade-btn-secondary text-xs px-4 py-2"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {visibleGames.map((g) => {
            const active = selectedGame === g.id;
            const fit = getSquadFit(g, playerCount);
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelect(g.id)}
                className={`group rounded-card border-2 text-left overflow-hidden transition-all flex flex-col ${
                  active
                    ? 'border-arcade-orange bg-arcade-surface shadow-glow'
                    : 'border-arcade-border bg-arcade-surface hover:border-white/25 hover:-translate-y-0.5'
                }`}
              >
                <div className="relative w-full aspect-[16/10] overflow-hidden shrink-0">
                  <GameArtwork gameId={g.id} compact />
                  {active && (
                    <span className="arcade-pill absolute top-2 left-2 px-2 py-1 rounded bg-arcade-orange text-arcade-bg font-mono text-[0.6875rem] font-extrabold uppercase shadow-sm inline-flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      LOCKED IN
                    </span>
                  )}
                  <span
                    className={`arcade-pill absolute top-2 right-2 px-1.5 py-1 rounded font-mono text-[0.6875rem] tabular-nums font-bold border backdrop-blur-sm ${
                      fit.ok
                        ? 'bg-emerald-950/75 text-arcade-lime border-arcade-lime/40'
                        : 'bg-amber-950/80 text-amber-300 border-amber-400/45'
                    }`}
                  >
                    {fit.label}
                  </span>
                </div>

                <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1.5">
                  <div className="space-y-0.5">
                    <p className="font-display font-bold text-xs sm:text-sm text-arcade-text leading-snug line-clamp-1">
                      {g.name}
                    </p>
                    <p className="text-xs text-arcade-text-secondary leading-snug line-clamp-1">
                      {g.tagline}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-1 font-mono text-xs tabular-nums text-arcade-text-muted pt-1 border-t border-arcade-divider">
                    <span>
                      {g.minPlayers}–{g.maxPlayers}p
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {g.estimatedMinutes.replace(' min', 'm')}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Show All / Show Fewer Toggle */}
      {isCollapsedEligible && filtered.length > 8 && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="arcade-btn-secondary text-xs px-5 py-2 inline-flex items-center gap-1.5"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-4 h-4" />
                <span>Show fewer</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" />
                <span>Show all {filtered.length} games</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
