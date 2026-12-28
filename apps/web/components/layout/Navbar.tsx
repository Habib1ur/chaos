'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Plus, User, X } from 'lucide-react';
import { ChaosLogo } from '../shared/ChaosLogo';
import { CommandSearch } from './CommandSearch';
import { useChaosStore } from '@/stores/useChaosStore';

export function Navbar() {
  const pathname = usePathname();
  const user = useChaosStore((s) => s.user);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Focus-first in-game mode: hide marketing navbar inside active game rooms
  if (pathname.startsWith('/room/') && pathname !== '/room/create' && pathname !== '/room/join') {
    return null;
  }

  const navLinks = [
    { href: '/', label: 'Discover' },
    { href: '/games', label: 'Games' },
    { href: '/room/join', label: 'Rooms' },
    { href: '/leaderboard', label: 'Leaderboard' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-arcade-border bg-arcade-bg/90 backdrop-blur-md">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 h-[68px] flex items-center justify-between gap-4">
        <Link
          href="/"
          className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-arcade-orange rounded-lg"
        >
          <ChaosLogo />
        </Link>

        <nav className="hidden md:flex items-center gap-1" aria-label="Primary">
          {navLinks.map((link) => {
            const active =
              link.href === '/'
                ? pathname === '/'
                : link.href === '/room/join'
                  ? pathname.startsWith('/room/')
                  : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`px-3.5 py-2 rounded-btn text-sm font-semibold transition-colors ${
                  active
                    ? 'text-arcade-orange bg-arcade-surface'
                    : 'text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-surface/60'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <CommandSearch />

          <Link
            href="/profile"
            className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] rounded-btn bg-arcade-surface-secondary border border-arcade-border text-sm font-semibold text-arcade-text hover:bg-arcade-surface-hover transition-colors"
          >
            <User className="w-4 h-4 text-arcade-purple" />
            <span>{user?.displayName || user?.nickname || 'Profile'}</span>
          </Link>

          <Link href="/room/create" className="arcade-btn-primary text-sm px-4 py-2">
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Create Room</span>
            <span className="sm:hidden">Create</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            className="md:hidden w-11 h-11 rounded-btn bg-arcade-surface-secondary border border-arcade-border flex items-center justify-center text-arcade-text"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-arcade-border bg-arcade-bg-secondary px-4 py-3 space-y-1">
          {[
            ...navLinks,
            { href: '/decks', label: 'Custom Decks' },
            { href: '/how-to-play', label: 'How to Play' },
            { href: '/profile', label: 'Profile' },
          ].map((link) => {
            const active =
              link.href === '/'
                ? pathname === '/'
                : link.href === '/room/join'
                  ? pathname.startsWith('/room/')
                  : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
                className={`block px-3.5 py-2.5 rounded-btn text-sm font-semibold ${
                  active
                    ? 'bg-arcade-surface text-arcade-orange'
                    : 'text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();

  if (pathname.startsWith('/room/') && pathname !== '/room/create' && pathname !== '/room/join') {
    return null;
  }

  const items = [
    { href: '/', label: 'Home', icon: '🏠' },
    { href: '/games', label: 'Games', icon: '🎮' },
    { href: '/room/join', label: 'Rooms', icon: '🚪' },
    { href: '/leaderboard', label: 'Ranks', icon: '🏆' },
    { href: '/profile', label: 'Profile', icon: '👤' },
  ];

  return (
    <>
      <div className="md:hidden h-20 shrink-0" aria-hidden="true" />
      <nav
        aria-label="Mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-arcade-border bg-arcade-bg/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16">
          {items.map((item) => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : item.href === '/room/join'
                  ? pathname.startsWith('/room/')
                  : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-xs font-semibold min-h-[44px] ${
                  active ? 'text-arcade-orange' : 'text-arcade-text-secondary'
                }`}
              >
                <span className="text-lg leading-none" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
