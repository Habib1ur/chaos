'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

export function emitRouteStart() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('chaos:route-start'));
  }
}

function RouteProgressBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [navigating, setNavigating] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  useEffect(() => {
    clearTimer();
    setNavigating(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    const startBar = () => {
      clearTimer();
      setNavigating(true);
      timeoutRef.current = window.setTimeout(() => {
        setNavigating(false);
        timeoutRef.current = null;
      }, 6000);
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!anchor || !(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        const currentKey = `${window.location.pathname}${window.location.search}`;
        const destKey = `${dest.pathname}${dest.search}`;
        if (destKey === currentKey) return;
        startBar();
      } catch {
        // Ignore malformed URLs
      }
    };

    window.addEventListener('chaos:route-start', startBar);
    document.addEventListener('click', onClick, true);
    return () => {
      clearTimer();
      window.removeEventListener('chaos:route-start', startBar);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  if (!navigating) return null;

  return (
    <div className="fixed top-0 inset-x-0 z-[90] pointer-events-none" aria-hidden="false">
      <progress aria-label="Loading page" className="arcade-nav-progress" />
    </div>
  );
}

export function RouteProgressBar() {
  return (
    <Suspense fallback={null}>
      <RouteProgressBarInner />
    </Suspense>
  );
}
