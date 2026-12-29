type Listener = (...args: unknown[]) => void;

const ACK_TIMEOUT_MS = 12_000;
const HEARTBEAT_INTERVAL_MS = 25_000;
const HEARTBEAT_TIMEOUT_MS = 8_000;
const RESUME_PING_TIMEOUT_MS = 2_500;
const MAX_BACKOFF_MS = 10_000;

/**
 * Lightweight Socket.IO-compatible adapter over native WebSocket for
 * Cloudflare Workers Durable Objects (`wss://<worker>/ws?room=CODE`).
 * Includes ack timeouts, flush-on-close, ping/pong zombie-socket detection,
 * foreground resume recovery, and unbounded capped-backoff reconnect.
 */
export class CfWebSocketAdapter {
  private ws: WebSocket | null = null;
  private activeRoomCode: string | null = null;
  private connectPromise: Promise<WebSocket> | null = null;
  private connectPromiseCode: string | null = null;
  private ackSeq = 1;
  private readonly pendingAcks = new Map<
    number,
    { cb: (res: unknown) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private readonly listeners = new Map<string, Set<Listener>>();
  private authToken: string | null = null;
  private manualDisconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  public connected = false;

  constructor(private readonly baseUrl: string) {}

  private wsBase(): string {
    return this.baseUrl.replace(/^http/i, 'ws').replace(/\/+$/, '');
  }

  private fire(event: string, ...args: unknown[]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(...args);
      } catch {
        // ignore listener errors
      }
    }
  }

  private flushPendingAcks(error: string): void {
    for (const [id, entry] of this.pendingAcks.entries()) {
      clearTimeout(entry.timer);
      this.pendingAcks.delete(id);
      try {
        entry.cb({ ok: false, error });
      } catch {
        // ignore
      }
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pongTimeoutTimer) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private clearPongTimeout(): void {
    if (this.pongTimeoutTimer) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private sendPing(timeoutMs: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    const targetWs = this.ws;
    this.clearPongTimeout();
    try {
      targetWs.send(JSON.stringify({ e: 'ping', d: { t: Date.now() } }));
    } catch {
      this.handleZombieSocket(targetWs);
      return;
    }
    this.pongTimeoutTimer = setTimeout(() => {
      this.pongTimeoutTimer = null;
      if (this.ws === targetWs) {
        this.handleZombieSocket(targetWs);
      }
    }, timeoutMs);
  }

  private startHeartbeat(): void {
    this.clearHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendPing(HEARTBEAT_TIMEOUT_MS);
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private handleZombieSocket(deadWs: WebSocket): void {
    if (this.ws !== deadWs) return;
    this.clearHeartbeat();
    this.connected = false;
    this.connectPromise = null;
    this.connectPromiseCode = null;
    try {
      deadWs.onopen = null;
      deadWs.onclose = null;
      deadWs.onerror = null;
      deadWs.onmessage = null;
      deadWs.close();
    } catch {
      // ignore
    }
    this.ws = null;
    this.flushPendingAcks('Connection lost.');
    this.fire('disconnect');
    if (!this.manualDisconnect && this.activeRoomCode) {
      this.reconnectAttempts = 0;
      void this.ensureRoomConnection(this.activeRoomCode).catch(() => {
        this.scheduleReconnect();
      });
    }
  }

  private scheduleReconnect(): void {
    if (this.manualDisconnect || !this.activeRoomCode) {
      return;
    }
    this.clearReconnectTimer();
    const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(this.reconnectAttempts, 4));
    this.reconnectAttempts += 1;
    const code = this.activeRoomCode;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualDisconnect || this.activeRoomCode !== code) return;
      void this.ensureRoomConnection(code).catch(() => {
        this.scheduleReconnect();
      });
    }, delay);
  }

  public on(event: string, listener: Listener): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return this;
  }

  public off(event: string, listener?: Listener): this {
    if (!listener) {
      this.listeners.delete(event);
      return this;
    }
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  public removeListener(event: string, listener?: Listener): this {
    return this.off(event, listener);
  }

  public removeAllListeners(event?: string): this {
    if (event) this.listeners.delete(event);
    else this.listeners.clear();
    return this;
  }

  public once(event: string, listener: Listener): this {
    const wrapper: Listener = (...args) => {
      this.off(event, wrapper);
      listener(...args);
    };
    return this.on(event, wrapper);
  }

  public connect(): this {
    this.manualDisconnect = false;
    if (this.activeRoomCode && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
      this.reconnectAttempts = 0;
      void this.ensureRoomConnection(this.activeRoomCode).catch(() => {
        this.scheduleReconnect();
      });
    }
    return this;
  }

  public close(): this {
    this.disconnect();
    return this;
  }

  /**
   * Called when the mobile app returns to the foreground or the user taps retry.
   * Immediately checks an apparently open socket via ping/pong to detect OS-killed
   * zombie TCP connections, or reconnects immediately if already closed.
   */
  public resumeConnection(): void {
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    if (!this.activeRoomCode) return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendPing(RESUME_PING_TIMEOUT_MS);
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }
    void this.ensureRoomConnection(this.activeRoomCode).catch(() => {
      this.scheduleReconnect();
    });
  }

  /**
   * Forces a fresh WebSocket connection to the active room (used if an ack
   * times out on a half-open socket after returning from background).
   */
  public forceReconnect(): void {
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    const code = this.activeRoomCode;
    if (this.ws) {
      const oldWs = this.ws;
      this.clearHeartbeat();
      this.connected = false;
      this.connectPromise = null;
      this.connectPromiseCode = null;
      try {
        oldWs.onopen = null;
        oldWs.onclose = null;
        oldWs.onerror = null;
        oldWs.onmessage = null;
        oldWs.close();
      } catch {
        // ignore
      }
      this.ws = null;
      this.flushPendingAcks('Connection lost.');
      this.fire('disconnect');
    }
    if (code) {
      void this.ensureRoomConnection(code).catch(() => {
        this.scheduleReconnect();
      });
    }
  }

  private ensureRoomConnection(roomCode: string): Promise<WebSocket> {
    const upper = roomCode.trim().toUpperCase();
    if (this.ws && this.activeRoomCode === upper && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }
    if (
      this.connectPromise &&
      this.connectPromiseCode === upper &&
      this.ws &&
      this.ws.readyState === WebSocket.CONNECTING
    ) {
      return this.connectPromise;
    }
    this.clearReconnectTimer();
    this.clearHeartbeat();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.manualDisconnect = false;
    this.activeRoomCode = upper;
    this.connectPromiseCode = upper;

    const promise = new Promise<WebSocket>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(`${this.wsBase()}/ws?room=${encodeURIComponent(upper)}`);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.connected = true;
        this.reconnectAttempts = 0;
        this.connectPromise = null;
        this.connectPromiseCode = null;
        this.startHeartbeat();
        if (this.authToken) {
          try {
            ws.send(JSON.stringify({ e: 'auth:identify', d: { token: this.authToken } }));
          } catch {
            // ignore
          }
        }
        this.fire('connect');
        if (!settled) {
          settled = true;
          resolve(ws);
        }
      };

      ws.onerror = (err) => {
        if (this.ws !== ws) return;
        this.clearHeartbeat();
        this.connected = false;
        this.connectPromise = null;
        this.connectPromiseCode = null;
        this.flushPendingAcks('Connection lost.');
        this.fire('connect_error', err);
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.clearHeartbeat();
        this.connected = false;
        this.connectPromise = null;
        this.connectPromiseCode = null;
        this.ws = null;
        this.flushPendingAcks('Connection lost.');
        this.fire('disconnect');
        if (!settled) {
          settled = true;
          reject(new Error('Connection closed.'));
        }
        this.scheduleReconnect();
      };

      ws.onmessage = (evt) => {
        if (this.ws !== ws) return;
        // Any server frame confirms the socket is alive
        this.clearPongTimeout();
        try {
          const msg = JSON.parse(String(evt.data)) as {
            e?: string;
            d?: unknown;
            ack?: number;
          };
          if (msg.e === 'pong') {
            return;
          }
          if (typeof msg.ack === 'number') {
            const entry = this.pendingAcks.get(msg.ack);
            if (entry) {
              clearTimeout(entry.timer);
              this.pendingAcks.delete(msg.ack);
              entry.cb(msg.d);
            }
          } else if (msg.e) {
            this.fire(msg.e, msg.d);
          }
        } catch {
          // ignore malformed frame
        }
      };
    });

    this.connectPromise = promise;
    return promise;
  }

  public emit(event: string, ...args: unknown[]): this {
    let cb: ((res: unknown) => void) | undefined;
    let payload: unknown = undefined;
    if (args.length > 0 && typeof args[args.length - 1] === 'function') {
      cb = args.pop() as (res: unknown) => void;
    }
    if (args.length > 0) {
      payload = args[0];
    }

    const sendFrame = (ws: WebSocket, data: unknown) => {
      const id = cb ? this.ackSeq++ : undefined;
      if (id !== undefined && cb) {
        const timer = setTimeout(() => {
          const entry = this.pendingAcks.get(id);
          if (entry) {
            this.pendingAcks.delete(id);
            entry.cb({ ok: false, error: 'Request timed out. Please try again.' });
          }
        }, ACK_TIMEOUT_MS);
        this.pendingAcks.set(id, { cb, timer });
      }
      ws.send(JSON.stringify({ e: event, d: data, id }));
    };

    if (event === 'room:create') {
      void (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        try {
          const res = await fetch(`${this.baseUrl}/api/rooms/new-code`, {
            signal: controller.signal,
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = (await res.json()) as { ok?: boolean; code?: string };
          const code = typeof json?.code === 'string' ? json.code : '';
          if (!json?.ok || !code) throw new Error('Invalid room code response');
          const ws = await this.ensureRoomConnection(code);
          sendFrame(ws, { ...(payload as Record<string, unknown>), code });
        } catch {
          cb?.({ ok: false, error: 'Could not connect to Cloudflare backup server.' });
        } finally {
          clearTimeout(timer);
        }
      })();
      return this;
    }

    if (event === 'room:join' || event === 'room:rejoin' || event === 'player:reconnect') {
      const p = (payload ?? {}) as { code?: string; roomCode?: string };
      const code = String(p.code || p.roomCode || '').toUpperCase();
      if (!code) {
        cb?.({ ok: false, error: 'Missing room code.' });
        return this;
      }
      void (async () => {
        try {
          const ws = await this.ensureRoomConnection(code);
          sendFrame(ws, payload);
        } catch {
          cb?.({ ok: false, error: 'Could not connect to Cloudflare backup server.' });
        }
      })();
      return this;
    }

    if (event === 'room:leave') {
      this.activeRoomCode = null;
      this.clearReconnectTimer();
      const closeAfterLeave = () => {
        if (this.activeRoomCode !== null) return;
        this.clearHeartbeat();
        this.connected = false;
        this.connectPromise = null;
        this.connectPromiseCode = null;
        if (this.ws) {
          const oldWs = this.ws;
          try {
            oldWs.onopen = null;
            oldWs.onclose = null;
            oldWs.onerror = null;
            oldWs.onmessage = null;
            oldWs.close();
          } catch {
            // ignore
          }
          this.ws = null;
        }
      };
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const origCb = cb;
        cb = (res: unknown) => {
          closeAfterLeave();
          origCb?.(res);
        };
        sendFrame(this.ws, payload);
      } else {
        closeAfterLeave();
        cb?.({ ok: true });
      }
      return this;
    }

    if (event === 'auth:identify') {
      const p = (payload ?? {}) as { token?: string };
      if (typeof p.token === 'string' && p.token.trim()) {
        this.authToken = p.token.trim();
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        sendFrame(this.ws, payload);
      } else {
        cb?.({ ok: true });
      }
      return this;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      sendFrame(this.ws, payload);
    } else {
      cb?.({ ok: false, error: 'Not connected to room.' });
    }
    return this;
  }

  public disconnect(): void {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    this.clearHeartbeat();
    this.connected = false;
    this.connectPromise = null;
    this.connectPromiseCode = null;
    this.flushPendingAcks('Disconnected.');
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.activeRoomCode = null;
  }
}
