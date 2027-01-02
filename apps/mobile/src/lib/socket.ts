import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@chaos/shared';
import { AUTH_TOKEN_KEY } from './api';
import { getStoredItem } from './storage';
import { CfWebSocketAdapter } from './cfSocketAdapter';
import {
  getActiveBackendKind,
  getActiveBackendUrl,
  onBackendChanged,
  probeAndResolveBackend,
  resetResolvedBackend,
} from './backendResolver';

type ChaosSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type AnyListener = (...args: unknown[]) => void;

/**
 * Stable socket proxy that keeps all registered listeners alive across
 * automatic Render <-> Cloudflare failover without leaving screens bound
 * to a dead socket instance.
 */
let realSocket: ChaosSocket | null = null;
let activeSocketUrl: string | null = null;
let activeSocketKind: string | null = null;
let proxyInstance: ChaosSocket | null = null;
const registeredListeners = new Map<string, Set<AnyListener>>();
let latestAuthToken: string | null = null;
let consecutiveSocketErrors = 0;

function createRealSocket(targetUrl: string): ChaosSocket {
  const kind = getActiveBackendKind();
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
    consecutiveSocketErrors = 0;
    void getStoredItem(AUTH_TOKEN_KEY).then((stored) => {
      const tok = stored || latestAuthToken;
      if (tok && sock.connected) {
        sock.emit('auth:identify', { token: tok });
      }
    });
  });

  sock.on('connect_error', () => {
    consecutiveSocketErrors += 1;
    if (consecutiveSocketErrors >= 2) {
      consecutiveSocketErrors = 0;
      void probeAndResolveBackend(true);
    }
  });

  // Migrate all existing screen listeners onto the new socket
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
    realSocket = createRealSocket(targetUrl);
  }
  return realSocket;
}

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
        (realSocket as unknown as { removeAllListeners: (e?: string) => void }).removeAllListeners(
          event
        );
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
  }
  // Immediately spin up new socket and re-attach all active listeners
  ensureRealSocket();
});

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

export function reconnectChaosSocket(): ChaosSocket {
  resetResolvedBackend();
  if (realSocket) {
    try {
      realSocket.disconnect();
    } catch {
      // ignore
    }
    realSocket = null;
    activeSocketUrl = null;
    activeSocketKind = null;
  }
  void probeAndResolveBackend(true).then(() => {
    ensureRealSocket();
  });
  return getChaosSocket();
}

export function identifySocketWithToken(token: string | null): void {
  if (!token) return;
  latestAuthToken = token;
  if (realSocket?.connected) {
    realSocket.emit('auth:identify', { token });
  }
}

export function warmUpChaosServer(): void {
  void probeAndResolveBackend().then(() => {
    getChaosSocket();
  });
}
