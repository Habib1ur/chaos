'use client';

import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@chaos/shared';
import { CfWebSocketAdapter } from './cfSocketAdapter';
import {
  getActiveBackendKind,
  getActiveBackendUrl,
  onBackendChanged,
  probeAndResolveBackend,
} from './backendResolver';

type ChaosSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type AnyListener = (...args: unknown[]) => void;

/**
 * Stable singleton socket proxy that preserves all registered event listeners
 * across automatic Render <-> Cloudflare failover so mounted components
 * (VoiceProvider, RoomPage, InvitePopup) never remain attached to a dead socket.
 */
let realSocket: ChaosSocket | null = null;
let activeSocketUrl: string | null = null;
let activeSocketKind: string | null = null;
let proxyInstance: ChaosSocket | null = null;
const registeredListeners = new Map<string, Set<AnyListener>>();
let latestAuthToken: string | null = null;
let warmedUp = false;
let consecutiveErrors = 0;

function createRealSocket(targetUrl: string, kind: 'render' | 'cloudflare'): ChaosSocket {
  const sock =
    kind === 'cloudflare'
      ? (new CfWebSocketAdapter(targetUrl) as unknown as ChaosSocket)
      : io(targetUrl, {
          autoConnect: true,
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 8000,
        });

  sock.on('connect', () => {
    consecutiveErrors = 0;
    const tok =
      latestAuthToken ||
      (typeof window !== 'undefined' ? localStorage.getItem('chaos_auth_token') : null);
    if (tok && sock.connected) {
      sock.emit('auth:identify', { token: tok });
    }
  });

  if (kind === 'render') {
    sock.on('connect_error', () => {
      consecutiveErrors += 1;
      if (consecutiveErrors >= 2) {
        consecutiveErrors = 0;
        void probeAndResolveBackend(true);
      }
    });
  }

  for (const [ev, set] of registeredListeners.entries()) {
    for (const fn of set) {
      (sock as unknown as { on: (e: string, l: AnyListener) => void }).on(ev, fn);
    }
  }

  return sock;
}

function ensureRealSocket(): ChaosSocket {
  const targetUrl = getActiveBackendUrl();
  const kind = getActiveBackendKind();
  if (!realSocket || activeSocketUrl !== targetUrl || activeSocketKind !== kind) {
    if (realSocket) {
      try {
        realSocket.disconnect();
      } catch {
        // ignore
      }
    }
    activeSocketUrl = targetUrl;
    activeSocketKind = kind;
    realSocket = createRealSocket(targetUrl, kind);
  }
  return realSocket;
}

onBackendChanged(() => {
  if (realSocket) {
    try {
      realSocket.disconnect();
    } catch {
      // ignore
    }
    realSocket = null;
    activeSocketUrl = null;
    activeSocketKind = null;
    if (registeredListeners.size > 0) {
      ensureRealSocket();
    }
  }
});

function buildProxy(): ChaosSocket {
  const proxy = {
    get connected() {
      return Boolean(realSocket?.connected);
    },
    get id() {
      return realSocket?.id;
    },
    on(event: string, listener: AnyListener) {
      let set = registeredListeners.get(event);
      if (!set) {
        set = new Set();
        registeredListeners.set(event, set);
      }
      set.add(listener);
      (ensureRealSocket() as unknown as { on: (e: string, l: AnyListener) => void }).on(
        event,
        listener
      );
      return proxy;
    },
    off(event: string, listener?: AnyListener) {
      if (!listener) {
        registeredListeners.delete(event);
      } else {
        registeredListeners.get(event)?.delete(listener);
      }
      if (realSocket) {
        (realSocket as unknown as { off: (e: string, l?: AnyListener) => void }).off(
          event,
          listener
        );
      }
      return proxy;
    },
    removeListener(event: string, listener?: AnyListener) {
      return proxy.off(event, listener);
    },
    removeAllListeners(event?: string) {
      if (event) registeredListeners.delete(event);
      else registeredListeners.clear();
      if (realSocket) {
        (
          realSocket as unknown as { removeAllListeners: (e?: string) => void }
        ).removeAllListeners(event);
      }
      return proxy;
    },
    once(event: string, listener: AnyListener) {
      const wrapper: AnyListener = (...args) => {
        proxy.off(event, wrapper);
        listener(...args);
      };
      return proxy.on(event, wrapper);
    },
    emit(event: string, ...args: unknown[]) {
      if (event === 'auth:identify') {
        const p = args[0] as { token?: string } | undefined;
        if (typeof p?.token === 'string' && p.token.trim()) {
          latestAuthToken = p.token.trim();
        }
      }
      (ensureRealSocket() as unknown as { emit: (e: string, ...a: unknown[]) => void }).emit(
        event,
        ...args
      );
      return proxy;
    },
    connect() {
      ensureRealSocket().connect();
      return proxy;
    },
    close() {
      realSocket?.close();
      return proxy;
    },
    disconnect() {
      realSocket?.disconnect();
      return proxy;
    },
  };
  return proxy as unknown as ChaosSocket;
}

export function getChaosSocket(): ChaosSocket {
  if (!proxyInstance) {
    proxyInstance = buildProxy();
  }
  ensureRealSocket();
  return proxyInstance;
}

export function resumeChaosSocket(): void {
  const sock = ensureRealSocket();
  const maybeCf: unknown = sock;
  if (maybeCf instanceof CfWebSocketAdapter) {
    maybeCf.resumeConnection();
    return;
  }
  if (!sock.connected) {
    sock.connect();
  }
}

export function forceCycleChaosSocket(): void {
  const sock = ensureRealSocket();
  const maybeCf: unknown = sock;
  if (maybeCf instanceof CfWebSocketAdapter) {
    maybeCf.forceReconnect();
    return;
  }
  try {
    sock.disconnect();
  } catch {
    // ignore
  }
  sock.connect();
}

/** Pre-wake Primary (Render) or automatically fail over to Cloudflare Workers. */
export function warmUpChaosServer() {
  if (typeof window === 'undefined' || warmedUp) return;
  warmedUp = true;
  void probeAndResolveBackend()
    .then(() => {
      getChaosSocket();
    })
    .catch(() => {
      warmedUp = false;
    });
}
