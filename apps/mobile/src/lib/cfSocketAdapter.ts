type Listener = (...args: unknown[]) => void;

const ACK_TIMEOUT_MS = 12_000;
const MAX_RECONNECT_ATTEMPTS = 5;

/**
 * Lightweight Socket.IO-compatible adapter over native WebSocket for
 * Cloudflare Workers Durable Objects (`wss://<worker>/ws?room=CODE`).
 * Includes ack timeouts, flush-on-close, and bounded exponential-backoff reconnect.
 */
export class CfWebSocketAdapter {
  private ws: WebSocket | null = null;
  private activeRoomCode: string | null = null;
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

  private scheduleReconnect(): void {
    if (
      this.manualDisconnect ||
      !this.activeRoomCode ||
      this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS
    ) {
      return;
    }
    this.clearReconnectTimer();
    const delay = Math.min(10_000, 1000 * 2 ** this.reconnectAttempts);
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
    return this;
  }

  public close(): this {
    this.disconnect();
    return this;
  }

  private ensureRoomConnection(roomCode: string): Promise<WebSocket> {
    const upper = roomCode.trim().toUpperCase();
    if (this.ws && this.activeRoomCode === upper && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }
    this.clearReconnectTimer();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
    }
    this.manualDisconnect = false;
    this.activeRoomCode = upper;
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(`${this.wsBase()}/ws?room=${encodeURIComponent(upper)}`);
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        this.reconnectAttempts = 0;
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
        this.connected = false;
        this.flushPendingAcks('Connection lost.');
        this.fire('connect_error', err);
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      ws.onclose = () => {
        this.connected = false;
        this.flushPendingAcks('Connection lost.');
        this.fire('disconnect');
        this.scheduleReconnect();
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            e?: string;
            d?: unknown;
            ack?: number;
          };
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
        try {
          const res = await fetch(`${this.baseUrl}/api/rooms/new-code`);
          const json = (await res.json()) as { ok: boolean; code: string };
          const code = json.code;
          const ws = await this.ensureRoomConnection(code);
          sendFrame(ws, { ...(payload as Record<string, unknown>), code });
        } catch {
          cb?.({ ok: false, error: 'Could not connect to Cloudflare backup server.' });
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
    this.connected = false;
    this.flushPendingAcks('Disconnected.');
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.activeRoomCode = null;
  }
}
