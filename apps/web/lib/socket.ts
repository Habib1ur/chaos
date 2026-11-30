'use client';

import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@chaos/shared';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

let socketInstance: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
let warmedUp = false;

export function getChaosSocket(): Socket<ServerToClientEvents, ClientToServerEvents> {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return socketInstance;
}

/** Pre-wake the Render backend and open the WebSocket handshake before room actions. */
export function warmUpChaosServer() {
  if (typeof window === 'undefined' || warmedUp) return;
  warmedUp = true;
  fetch(`${SOCKET_URL}/health`, { method: 'GET', mode: 'cors', keepalive: true }).catch(() => {});
  getChaosSocket();
}
