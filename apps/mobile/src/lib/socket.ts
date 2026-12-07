import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@chaos/shared';
import { getServerUrl } from './config';
import { AUTH_TOKEN_KEY } from './api';
import { getStoredItem } from './storage';

let socketInstance: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
let activeSocketUrl: string | null = null;

export function getChaosSocket(): Socket<ServerToClientEvents, ClientToServerEvents> {
  const targetUrl = getServerUrl();
  if (!socketInstance || activeSocketUrl !== targetUrl) {
    if (socketInstance) {
      socketInstance.disconnect();
    }
    activeSocketUrl = targetUrl;
    socketInstance = io(targetUrl, {
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 15,
      reconnectionDelay: 1000,
    });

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

export function reconnectChaosSocket(): Socket<ServerToClientEvents, ClientToServerEvents> {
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
  const url = getServerUrl();
  fetch(`${url}/health`, { method: 'GET' }).catch(() => {});
  getChaosSocket();
}
