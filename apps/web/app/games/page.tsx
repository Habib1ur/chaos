'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Dices, Heart, Search, Users, X } from 'lucide-react';
import { GAME_CATALOG, type GameCatalogCategory, type GameCatalogItem } from '@chaos/shared';
import { GameArtwork } from '@/components/shared/GameArtwork';
import { NativeModalDialog } from '@/components/shared/NativeModalDialog';

const CATEGORY_TABS: Array<{ id: 'all' | GameCatalogCategory; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'featured', label: 'FEATURED' },
  { id: 'truth-dare', label: 'TRUTH & DARE' },
  { id: 'anonymous', label: 'ANONYMOUS' },
  { id: 'social', label: 'SOCIAL' },
  { id: 'party', label: 'PARTY' },
  { id: 'voting', label: 'VOTING' },
  { id: 'quick', label: 'QUICK GAMES' },
  { id: 'custom', label: 'CUSTOM' },
];

export default function GamesPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | GameCatalogCategory>('all');
  const [selectedGame, setSelectedGame] = useState<GameCatalogItem | null>(null);
  const [rolling, setRolling] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('chaos_favorites') || '[]');
      if (Array.isArray(saved)) setFavorites(saved);
    } catch {
      // ignore
    }
  }, []);

  const filteredGames = useMemo(() => {
    return GAME_CATALOG.filter((g) => {
      const matchesCat = category === 'all' || g.categories.includes(category);
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [category, search]);

  const toggleFavorite = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('chaos_favorites', JSON.stringify(next));
      return next;
    });
  };

  const surpriseMe = () => {
    if (rolling) return;
    setRolling(true);
    setTimeout(() => {
      const pick = GAME_CATALOG[Math.floor(Math.random() * GAME_CATALOG.length)];
      setRolling(false);
      setSelectedGame(pick);
    }, 450);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-purple">
            {GAME_CATALOG.length} Games Available
          </span>
          <h1 className="page-title font-bold text-arcade-text mt-1">PICK YOUR POISON.</h1>
          <p className="text-sm sm:text-base text-arcade-text-secondary mt-1">
            Find your next favorite way to ruin game night.
          </p>
        </div>

        <button type="button" onClick={surpriseMe} className="arcade-btn-secondary shrink-0">
          <Dices className={`w-4 h-4 text-arcade-orange ${rolling ? 'motion-safe:animate-spin' : ''}`} />
          <span>{rolling ? 'Rolling...' : 'Surprise Me'}</span>
        </button>
      </div>

      {/* Search & Category Tabs */}
      <div className="space-y-3">
        <search className="block relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-arcade-text-muted pointer-events-none" />
          <label htmlFor="game-search" className="sr-only">
            Search games
          </label>
          <input
            id="game-search"
            name="gameSearch"
            type="search"
            enterKeyHint="search"
            autoCorrect="off"
            spellCheck={false}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search games by title or vibe..."
            className="arcade-input w-full pl-10 text-base sm:text-sm"
          />
        </search>

        <div
          role="tablist"
          aria-label="Game categories"
          className="flex items-center gap-2 overflow-x-auto scroll-strip-fade pb-1"
        >
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={category === tab.id}
              onClick={() => setCategory(tab.id)}
              className={`px-3.5 py-2 min-h-[40px] rounded-btn font-mono text-xs font-bold tracking-wider whitespace-nowrap transition-colors ${
                category === tab.id
                  ? 'bg-arcade-orange text-arcade-bg'
                  : 'bg-arcade-surface border border-arcade-border text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-surface-hover'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Game Grid */}
      {filteredGames.length === 0 ? (
        <div className="arcade-card p-10 text-center space-y-3">
          <p className="font-display font-bold text-lg text-arcade-text">Nothing chaotic found.</p>
          <p className="text-sm text-arcade-text-secondary">
            Try clearing your search or picking another category.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {filteredGames.map((game) => {
            const isFav = favorites.includes(game.id);
            return (
              <div
                key={game.id}
                className="arcade-card arcade-card-interactive [container-type:inline-size] flex flex-col justify-between text-left overflow-hidden relative group"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedGame(game)}
                    aria-label={`Preview ${game.name}`}
                    className="block w-full h-full cursor-pointer text-left"
                  >
                    <GameArtwork gameId={game.id} compact />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => toggleFavorite(e, game.id)}
                    aria-pressed={isFav}
                    aria-label={
                      isFav
                        ? `Remove ${game.name} from favorites`
                        : `Add ${game.name} to favorites`
                    }
                    className="absolute top-2 right-2 w-10 h-10 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 flex items-center justify-center hover:bg-black/80 transition-colors touch-manipulation"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${
                        isFav ? 'fill-arcade-error text-arcade-error' : 'text-white/80'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between gap-2 min-h-0">
                  <button
                    type="button"
                    onClick={() => setSelectedGame(game)}
                    className="min-w-0 text-left cursor-pointer"
                  >
                    <h2 className="font-display font-bold text-sm sm:text-[15px] text-arcade-text truncate group-hover:text-arcade-orange transition-colors leading-tight">
                      {game.name}
                    </h2>
                    <p className="text-xs text-arcade-text-secondary truncate mt-0.5 leading-tight">
                      {game.tagline}
                    </p>
                  </button>

                  <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-arcade-divider shrink-0">
                    <div className="flex items-center gap-1 font-mono text-xs tabular-nums text-arcade-text-muted shrink-0">
                      <Users className="w-3.5 h-3.5" />
                      <span>
                        {game.minPlayers}–{game.maxPlayers}
                      </span>
                    </div>
                    <Link
                      href={`/room/create?game=${game.id}`}
                      aria-label={`Play ${game.name}`}
                      className="arcade-btn-primary text-xs px-3.5 py-2 shrink-0"
                    >
                      Play
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Game Details Modal */}
      <NativeModalDialog
        open={Boolean(selectedGame)}
        onClose={() => setSelectedGame(null)}
        ariaLabelledBy="game-details-title"
        contentClassName="w-full sm:max-w-lg bg-arcade-surface border border-arcade-border rounded-t-container sm:rounded-card overflow-hidden shadow-chaos"
      >
        {selectedGame && (
          <>
            <div className="relative">
              <GameArtwork gameId={selectedGame.id} />
              <button
                type="button"
                onClick={() => setSelectedGame(null)}
                aria-label="Close game details"
                className="absolute top-3 right-3 w-10 h-10 rounded-btn bg-black/60 text-arcade-text flex items-center justify-center hover:bg-black/80 touch-manipulation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold uppercase px-2.5 py-1 rounded bg-arcade-purple/15 text-arcade-purple">
                  {selectedGame.badge ?? 'Party Game'}
                </span>
                <span className="font-mono text-xs tabular-nums text-arcade-text-secondary">
                  {selectedGame.minPlayers}–{selectedGame.maxPlayers} players ·{' '}
                  {selectedGame.estimatedMinutes}
                </span>
              </div>

              <div>
                <h2 id="game-details-title" className="font-display font-bold text-2xl text-arcade-text">
                  {selectedGame.name}
                </h2>
                <p className="text-sm text-arcade-orange font-semibold mt-0.5">
                  {selectedGame.tagline}
                </p>
              </div>

              <p className="text-sm text-arcade-text-secondary leading-relaxed">
                {selectedGame.description}
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Link
                  href={`/room/create?game=${selectedGame.id}`}
                  className="arcade-btn-primary flex-1"
                >
                  Start Room with {selectedGame.name}
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedGame(null)}
                  className="arcade-btn-secondary"
                >
                  Close
                </button>
              </div>
            </div>
          </>
        )}
      </NativeModalDialog>
    </div>
  );
}
