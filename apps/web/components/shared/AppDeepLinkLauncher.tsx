'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Smartphone } from 'lucide-react';

interface AppDeepLinkLauncherProps {
  code: string;
}

/**
 * When a room invite link is opened on a phone browser or in-app WebView
 * (WhatsApp, Messenger, Instagram, SMS, QR scanner), this attempts to launch
 * the native CHAOS mobile app first. If the app isn't installed, it stays
 * seamlessly on the CHAOS web join page with no redirect loops or errors.
 */
export function AppDeepLinkLauncher({ code }: AppDeepLinkLauncherProps) {
  const normalizedCode = code.trim().toUpperCase();
  const [platform, setPlatform] = useState<'android' | 'ios' | null>(null);
  const [appUrl, setAppUrl] = useState<string>('');
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || normalizedCode.length < 4) return;

    // Never redirect if already running inside the installed PWA
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    const ua = window.navigator.userAgent || '';
    const isAndroid = /Android/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    if (!isAndroid && !isIOS) return;

    const encodedCode = encodeURIComponent(normalizedCode);
    const webFallbackUrl = `${window.location.origin}/room/join?code=${encodedCode}&web=1`;
    const customSchemeUrl = `chaos://room/join?code=${encodedCode}`;
    const androidIntentUrl =
      `intent://room/join?code=${encodedCode}` +
      `#Intent;scheme=chaos;package=ninja.habib.chaos;` +
      `S.browser_fallback_url=${encodeURIComponent(webFallbackUrl)};end`;

    const launchTarget = isAndroid ? androidIntentUrl : customSchemeUrl;
    setPlatform(isAndroid ? 'android' : 'ios');
    setAppUrl(launchTarget);

    const params = new URLSearchParams(window.location.search);
    const skipAuto = params.get('web') === '1';
    const triedKey = `chaos_app_tried_${normalizedCode}`;
    let alreadyTried = false;
    try {
      alreadyTried = sessionStorage.getItem(triedKey) === '1';
    } catch {
      // ignore storage restrictions
    }

    if (skipAuto || alreadyTried) return;

    try {
      sessionStorage.setItem(triedKey, '1');
    } catch {
      // ignore
    }

    setLaunching(true);
    let fallbackTimer: number | undefined;

    const cancelFallback = () => {
      if (fallbackTimer !== undefined) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = undefined;
      }
      setLaunching(false);
    };

    const onVisibilityChange = () => {
      if (document.hidden) cancelFallback();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', cancelFallback);

    fallbackTimer = window.setTimeout(() => {
      setLaunching(false);
    }, 1400);

    try {
      window.location.href = launchTarget;
    } catch {
      setLaunching(false);
    }

    return () => {
      if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', cancelFallback);
    };
  }, [normalizedCode]);

  if (!platform || !appUrl || normalizedCode.length < 4) return null;

  return (
    <div className="mb-4 arcade-card p-3.5 sm:p-4 border border-arcade-purple/50 bg-arcade-purple/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-btn bg-arcade-purple/20 border border-arcade-purple/40 flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5 text-arcade-purple" />
        </div>
        <div className="min-w-0">
          <p className="font-display font-bold text-sm text-arcade-text truncate">
            {launching ? 'Opening CHAOS app…' : 'Have the CHAOS app?'}
          </p>
          <p className="text-xs text-arcade-text-secondary">
            {launching
              ? 'No app found? Stay right here to join on web.'
              : 'Jump straight into the room with voice chat.'}
          </p>
        </div>
      </div>

      <a
        href={appUrl}
        className="arcade-btn-secondary border-arcade-purple/60 text-xs px-3.5 py-2 inline-flex items-center justify-center gap-1.5 shrink-0"
      >
        <span>Open in App</span>
        <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}
