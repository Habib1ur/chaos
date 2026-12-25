'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Search, X } from 'lucide-react';
import { GAME_CATALOG } from '@chaos/shared';

export function CommandSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const games = GAME_CATALOG.filter(
      (g) => !q || g.name.toLowerCase().includes(q) || g.tagline.toLowerCase().includes(q)
    ).map((g) => ({
      id: g.id,
      title: g.name,
      subtitle: g.tagline,
      href: `/room/create?game=${g.id}`,
      badge: g.badge ?? 'Game',
    }));

    const quickLinks = [
      { id: 'create', title: 'Create a Room', subtitle: 'Start a new private or public lobby', href: '/room/create', badge: 'Action' },
      { id: 'join', title: 'Join with Code', subtitle: 'Enter a 6-character room code', href: '/room/join', badge: 'Action' },
      { id: 'decks', title: 'Custom Prompt Decks', subtitle: 'Build and save your own prompt packs', href: '/decks', badge: 'Page' },
      { id: 'leaderboard', title: 'Public Rooms & Hall of Fame', subtitle: 'Browse open rooms and achievements', href: '/leaderboard', badge: 'Page' },
    ].filter((l) => !q || l.title.toLowerCase().includes(q));

    return [...quickLinks, ...games].slice(0, 8);
  }, [query]);

  const go = (href: string) => {
    setOpen(false);
    setQuery('');
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search games"
        className="inline-flex items-center justify-center gap-2 px-2.5 lg:px-3 py-2 min-h-[40px] min-w-[40px] rounded-btn border border-arcade-border bg-arcade-surface text-xs text-arcade-text-secondary hover:border-arcade-orange/50 hover:text-arcade-text transition-colors"
      >
        <Search className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
        <span className="hidden lg:inline">Search games...</span>
        <kbd className="hidden lg:inline px-1.5 py-0.5 rounded bg-arcade-bg border border-arcade-border text-[10px] font-mono text-arcade-text-muted">
          ⌘K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quick search"
          onClick={() => setOpen(false)}
        >
          <div
            className="arcade-card max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-arcade-border">
              <Search className="w-4 h-4 text-arcade-text-muted shrink-0" />
              <input
                autoFocus
                type="text"
                aria-label="Search games, rooms, or pages"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search games, rooms, or pages..."
                className="flex-1 bg-transparent text-arcade-text placeholder:text-arcade-text-muted focus:outline-none text-sm"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close search"
                className="p-1.5 rounded-lg hover:bg-arcade-surface-hover text-arcade-text-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {results.length === 0 ? (
                <p className="text-center text-sm text-arcade-text-muted py-6">
                  Nothing chaotic found.
                </p>
              ) : (
                results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(item.href)}
                    className="w-full p-3 rounded-btn hover:bg-arcade-surface-hover flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-arcade-text truncate">{item.title}</p>
                      <p className="text-xs text-arcade-text-secondary truncate">{item.subtitle}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-arcade-bg text-arcade-text-secondary border border-arcade-border">
                        {item.badge}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-arcade-orange" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
