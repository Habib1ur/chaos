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

let socketInstance: ChaosSocket | null = null;
let activeSocketUrl: string | null = null;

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
        reconnectionAttempts: 15,
        reconnectionDelay: 1000,
      });
    }

    socketInstance.on('connect', () => {
      void getStoredItem(AUTH_TOKEN_KEY).then((token) => {
        if (token && socketInstance?.connected) {
          socketInstance.emit('auth:identify', { token });
        }
      });
    });
  }
  return socketInstance;
}

export function reconnectChaosSocket(): ChaosSocket {
  resetResolvedBackend();
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    activeSocketUrl = null;
  }
  return getChaosSocket();
}

export function identifySocketWithToken(token: string | null): void {
  if (!token || !socketInstance?.connected) return;
  socketInstance.emit('auth:identify', { token });
}

export function warmUpChaosServer(): void {
  void probeAndResolveBackend().then(() => {
    getChaosSocket();
  });
}
