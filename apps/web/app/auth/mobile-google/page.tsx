'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  '562248930551-g3kb71fb1ld26rgfn1ddocet6349h0ij.apps.googleusercontent.com';

type GoogleWindow = Window & {
  google?: {
    accounts?: {
      id?: {
        initialize: (opts: {
          client_id: string;
          callback: (res: { credential?: string }) => void;
        }) => void;
        renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
      };
    };
  };
};

function isAllowedMobileRedirect(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'chaos:' || parsed.protocol === 'exp:') {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function MobileGoogleInner() {
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get('redirect') || 'chaos://auth/callback';
  const btnRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'redirecting' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isAllowedMobileRedirect(redirectParam)) {
      setStatus('error');
      setErrorMsg('Invalid mobile redirect URI.');
      return;
    }

    let cancelled = false;

    const win = window as GoogleWindow;

    const init = () => {
      if (cancelled || !btnRef.current || !win.google?.accounts?.id) return;
      win.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (res) => {
          if (!res.credential) {
            setStatus('error');
            setErrorMsg('Google did not return a credential.');
            return;
          }
          setStatus('redirecting');
          const sep = redirectParam.includes('?') ? '&' : '?';
          window.location.href = `${redirectParam}${sep}credential=${encodeURIComponent(
            res.credential
          )}`;
        },
      });
      btnRef.current.replaceChildren();
      win.google.accounts.id.renderButton(btnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 300,
        text: 'continue_with',
        shape: 'pill',
      });
      setStatus('ready');
    };

    if (win.google?.accounts?.id) {
      init();
      return () => {
        cancelled = true;
      };
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    const script = existing || document.createElement('script');
    if (!existing) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const onLoad = () => init();
    const onError = () => {
      if (!cancelled) {
        setStatus('error');
        setErrorMsg('Failed to load Google Sign-In.');
      }
    };

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    let attempts = 0;
    const poll = setInterval(() => {
      attempts += 1;
      if (win.google?.accounts?.id) {
        clearInterval(poll);
        init();
      } else if (attempts >= 48) {
        clearInterval(poll);
        if (!cancelled) {
          setStatus('error');
          setErrorMsg('Google Sign-In failed to load. Check ad blockers or network connection.');
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearInterval(poll);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
  }, [redirectParam]);

  return (
    <div className="min-h-dvh bg-arcade-bg text-arcade-text flex items-center justify-center p-6">
      <div className="arcade-card max-w-sm w-full p-6 text-center space-y-5">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-arcade-orange flex items-center justify-center font-black text-2xl text-arcade-bg">
          C
        </div>
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold tracking-tight">Sign in to CHAOS</h1>
          <p className="text-xs text-arcade-text-secondary">
            Continue with your Google account to return to the CHAOS app.
          </p>
        </div>

        <div className="min-h-[48px] flex items-center justify-center">
          <div ref={btnRef} />
        </div>

        {status === 'loading' && (
          <p className="text-xs text-arcade-text-secondary">Loading Google Sign-In...</p>
        )}
        {status === 'redirecting' && (
          <p className="text-xs text-arcade-lime font-bold">
            Signed in! Returning to CHAOS app...
          </p>
        )}
        {status === 'error' && errorMsg && (
          <p className="text-xs text-arcade-error font-semibold" role="alert">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
}

export default function MobileGoogleAuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-arcade-bg text-arcade-text flex items-center justify-center p-6">
          <p className="text-sm text-arcade-text-secondary">Loading...</p>
        </div>
      }
    >
      <MobileGoogleInner />
    </Suspense>
  );
}
