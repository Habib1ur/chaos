'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Search, X } from 'lucide-react';
import { GAME_CATALOG } from '@chaos/shared';
import { NativeModalDialog } from '@/components/shared/NativeModalDialog';

export function CommandSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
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

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  const go = (href: string) => {
    setOpen(false);
    setQuery('');
    router.push(href);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (results.length === 0 ? 0 : (i + 1) % results.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) =>
        results.length === 0 ? 0 : (i - 1 + results.length) % results.length
      );
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault();
      go(results[activeIdx].href);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search games, rooms, or pages"
        className="inline-flex items-center justify-center gap-2 px-2.5 lg:px-3 py-2 min-h-[40px] min-w-[40px] rounded-btn border border-arcade-border bg-arcade-surface text-xs text-arcade-text-secondary hover:border-arcade-orange/50 hover:text-arcade-text transition-colors"
      >
        <Search className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
        <span className="hidden lg:inline">Search games...</span>
        <kbd className="hidden lg:inline px-1.5 py-0.5 rounded bg-arcade-bg border border-arcade-border text-[0.6875rem] font-mono text-arcade-text-muted">
          ⌘K
        </kbd>
      </button>

      <NativeModalDialog
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel="Quick search"
        align="top"
        contentClassName="arcade-card max-w-lg w-full overflow-hidden"
      >
        <search className="flex items-center gap-2.5 px-4 py-3 border-b border-arcade-border">
          <Search className="w-4 h-4 text-arcade-text-muted shrink-0" />
          <input
            autoFocus
            type="search"
            enterKeyHint="search"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Search games, rooms, or pages"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search games, rooms, or pages..."
            className="flex-1 bg-transparent text-arcade-text placeholder:text-arcade-text-muted focus:outline-none text-base sm:text-sm"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close search"
            className="p-1.5 rounded-lg hover:bg-arcade-surface-hover text-arcade-text-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </search>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <p className="text-center text-sm text-arcade-text-muted py-6">
              Nothing chaotic found.
            </p>
          ) : (
            results.map((item, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => go(item.href)}
                  className={`w-full p-3 rounded-btn flex items-center justify-between gap-3 text-left transition-colors ${
                    selected ? 'bg-arcade-surface-hover' : 'hover:bg-arcade-surface-hover'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-arcade-text truncate">{item.title}</p>
                    <p className="text-xs text-arcade-text-secondary truncate">{item.subtitle}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="arcade-pill text-xs font-mono font-bold px-2 py-1 rounded bg-arcade-bg text-arcade-text-secondary border border-arcade-border">
                      {item.badge}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-arcade-orange" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </NativeModalDialog>
    </>
  );
}
