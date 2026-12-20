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

let socketInstance: ChaosSocket | null = null;
let activeSocketUrl: string | null = null;
let warmedUp = false;

onBackendChanged(() => {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    activeSocketUrl = null;
  }
});

export function getChaosSocket(): ChaosSocket {
  const targetUrl = getActiveBackendUrl();
  const kind = getActiveBackendKind();
  if (!socketInstance || activeSocketUrl !== targetUrl) {
    if (socketInstance) {
      socketInstance.disconnect();
    }
    activeSocketUrl = targetUrl;
    if (kind === 'cloudflare') {
      socketInstance = new CfWebSocketAdapter(targetUrl) as unknown as ChaosSocket;
    } else {
      socketInstance = io(targetUrl, {
        autoConnect: true,
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
      });
    }
  }
  return socketInstance;
}

/** Pre-wake Primary (Render) or automatically fail over to Cloudflare Workers. */
export function warmUpChaosServer() {
  if (typeof window === 'undefined' || warmedUp) return;
  warmedUp = true;
  void probeAndResolveBackend().then(() => {
    getChaosSocket();
  });
}
