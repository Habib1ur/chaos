import { GAME_CATALOG } from '@chaos/shared';
import { generateRoomCode, verifyToken } from './crypto';
import { getSessionSecret, type Env } from './types';

export { RoomDurableObject } from './roomDO';
export { SocialDurableObject } from './socialDO';

const sfuSessionHits = new Map<string, number[]>();
let sfuLastPrunedAt = 0;

function allowSfuNewSession(key: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 15;
  const cutoff = now - windowMs;
  if (sfuSessionHits.size > 500 && now - sfuLastPrunedAt >= windowMs) {
    sfuLastPrunedAt = now;
    for (const [k, list] of sfuSessionHits.entries()) {
      const kept = list.filter((t) => t > cutoff);
      if (kept.length === 0) sfuSessionHits.delete(k);
      else sfuSessionHits.set(k, kept);
    }
  }
  const list = (sfuSessionHits.get(key) ?? []).filter((t) => t > cutoff);
  if (list.length >= maxRequests) {
    sfuSessionHits.set(key, list);
    return false;
  }
  list.push(now);
  sfuSessionHits.set(key, list);
  return true;
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.FRONTEND_URL || 'https://chaos.habib.ninja,http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const base: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  };
  if (!origin) {
    return {
      ...base,
      'Access-Control-Allow-Origin': '*',
    };
  }
  if (allowed.includes(origin)) {
    return {
      ...base,
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
    };
  }
  return base;
}

function withCors(res: Response, headers: Record<string, string>): Response {
  const next = new Response(res.body, res);
  for (const [k, v] of Object.entries(headers)) {
    next.headers.set(k, v);
  }
  return next;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(req.url);
    const p = url.pathname;

    if (p === '/health') {
      return withCors(
        new Response(
          JSON.stringify({
            ok: true,
            service: 'chaos-cf-worker',
            timestamp: new Date().toISOString(),
          }),
          { headers: { 'Content-Type': 'application/json' } }
        ),
        cors
      );
    }

    if (p === '/health/db') {
      let dbStatus = 'do-sqlite';
      let ok = true;
      if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
        try {
          const base = env.SUPABASE_URL.replace(/\/+$/, '');
          const sbRes = await fetch(`${base}/rest/v1/User?select=id&limit=1`, {
            method: 'GET',
            headers: {
              apikey: env.SUPABASE_SERVICE_ROLE_KEY,
              Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            },
          });
          ok = sbRes.ok;
          dbStatus = sbRes.ok ? 'supabase-connected' : `supabase-error-${sbRes.status}`;
        } catch {
          ok = false;
          dbStatus = 'supabase-unreachable';
        }
      }
      return withCors(
        new Response(
          JSON.stringify({
            ok,
            db: dbStatus,
            timestamp: new Date().toISOString(),
          }),
          { status: ok ? 200 : 503, headers: { 'Content-Type': 'application/json' } }
        ),
        cors
      );
    }

    if (p === '/api/games') {
      return withCors(
        new Response(JSON.stringify({ ok: true, games: GAME_CATALOG }), {
          headers: { 'Content-Type': 'application/json' },
        }),
        cors
      );
    }

    // Cloudflare Realtime Serverless SFU proxy (keeps API token secret on edge + hard free-tier safety cap)
    if (p === '/api/sfu/status' && req.method === 'GET') {
      const configured = Boolean(env.CF_CALLS_APP_ID && env.CF_CALLS_APP_SECRET);
      if (!configured) {
        return withCors(
          new Response(JSON.stringify({ ok: true, enabled: false, reason: 'not-configured' }), {
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }
      const stub = env.SOCIAL.get(env.SOCIAL.idFromName('global'));
      const qRes = await stub.fetch('https://internal/internal/sfu/quota');
      const quota = (await qRes.json()) as {
        allowed: boolean;
        month: string;
        sessions: number;
        trackPulls: number;
        estGb: number;
        limitGb: number;
        maxSessions: number;
      };
      return withCors(
        new Response(
          JSON.stringify({
            ok: true,
            enabled: quota.allowed,
            reason: quota.allowed ? null : 'safety-cap-reached',
            quota,
          }),
          { headers: { 'Content-Type': 'application/json' } }
        ),
        cors
      );
    }

    if (p.startsWith('/api/sfu/sessions')) {
      const appId = env.CF_CALLS_APP_ID?.trim();
      const appSecret = env.CF_CALLS_APP_SECRET?.trim();
      if (!appId || !appSecret) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'SFU not configured.' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }

      // Require a valid signed room session token or user/guest Bearer token
      let secret = '';
      try {
        secret = getSessionSecret(env);
      } catch {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'Server auth secret not configured.' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }
      const authHeader = req.headers.get('Authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const payload = token ? verifyToken<Record<string, unknown>>(token, secret) : null;
      const isRoomToken =
        payload?.type === 'room' &&
        typeof payload.roomCode === 'string' &&
        typeof payload.playerId === 'string';
      const isUserOrGuestToken =
        typeof payload?.userId === 'string' || typeof payload?.guestId === 'string';
      if (!payload || (!isRoomToken && !isUserOrGuestToken)) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'Unauthorized SFU request.' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }

      // Strictly allowlist subpaths and HTTP methods
      const subPath = p.replace(/^\/api\/sfu/, '');
      const isNewSession = subPath === '/sessions/new' && req.method === 'POST';
      const isTrackOp =
        /^\/sessions\/[A-Za-z0-9_-]{8,128}\/tracks\/new$/.test(subPath) &&
        req.method === 'POST';
      const isRenegotiate =
        /^\/sessions\/[A-Za-z0-9_-]{8,128}\/renegotiate$/.test(subPath) &&
        req.method === 'PUT';
      const isTrackClose =
        /^\/sessions\/[A-Za-z0-9_-]{8,128}\/tracks\/close$/.test(subPath) &&
        req.method === 'PUT';
      if (!isNewSession && !isTrackOp && !isRenegotiate && !isTrackClose) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'Forbidden SFU endpoint.' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }

      if (isNewSession) {
        const callerKey =
          req.headers.get('CF-Connecting-IP') ||
          String(payload.playerId || payload.userId || payload.guestId || 'unknown');
        if (!allowSfuNewSession(callerKey)) {
          return withCors(
            new Response(
              JSON.stringify({ ok: false, error: 'Too many voice sessions created. Please wait.' }),
              { status: 429, headers: { 'Content-Type': 'application/json' } }
            ),
            cors
          );
        }
      }

      // Enforce payload size cap & hard free-tier safety cap BEFORE calling Cloudflare Realtime API
      const contentLen = Number(req.headers.get('Content-Length') || 0);
      if (Number.isFinite(contentLen) && contentLen > 65_536) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'SFU payload too large.' }), {
            status: 413,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }
      const rawBody = await req.text();
      if (rawBody.length > 65_536) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'SFU payload too large.' }), {
            status: 413,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }

      if (isNewSession || isTrackOp) {
        let remotePullCount = 0;
        if (isTrackOp && rawBody) {
          try {
            const parsedBody = JSON.parse(rawBody) as { tracks?: Array<{ location?: string }> };
            if (Array.isArray(parsedBody?.tracks)) {
              remotePullCount = parsedBody.tracks.filter((t) => t?.location === 'remote').length;
            }
          } catch {
            return withCors(
              new Response(JSON.stringify({ ok: false, error: 'Invalid SFU JSON payload.' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' },
              }),
              cors
            );
          }
        }
        const isPull = remotePullCount > 0;
        const stub = env.SOCIAL.get(env.SOCIAL.idFromName('global'));
        const recRes = await stub.fetch(
          isNewSession || isPull
            ? 'https://internal/internal/sfu/record'
            : 'https://internal/internal/sfu/quota',
          isNewSession || isPull
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  kind: isNewSession ? 'session' : 'pull',
                  count: isNewSession ? 1 : remotePullCount,
                }),
              }
            : undefined
        );
        const quota = (await recRes.json()) as { allowed?: boolean };
        if (!recRes.ok || quota.allowed === false) {
          return withCors(
            new Response(
              JSON.stringify({
                ok: false,
                error: 'SFU free-tier safety cap reached. Falling back to free P2P voice.',
                quota,
              }),
              { status: 429, headers: { 'Content-Type': 'application/json' } }
            ),
            cors
          );
        }
      }

      const cfUrl = `https://rtc.live.cloudflare.com/v1/apps/${appId}${subPath}`;
      const cfRes = await fetch(cfUrl, {
        method: req.method,
        headers: {
          Authorization: `Bearer ${appSecret}`,
          'Content-Type': 'application/json',
        },
        body: rawBody,
      });
      const text = await cfRes.text();
      return withCors(
        new Response(text, {
          status: cfRes.status,
          headers: { 'Content-Type': 'application/json' },
        }),
        cors
      );
    }

    // Automatic server-side Voice Anti-Spoiler Speech-to-Text (Cloudflare Workers AI Whisper)
    if (p === '/api/voice/spoiler-audio' && req.method === 'POST') {
      const code = (url.searchParams.get('room') || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(code)) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'Invalid room code.' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }
      const targetPlayerId = (url.searchParams.get('targetPlayerId') || '').trim();
      const targetQs = targetPlayerId ? `?targetPlayerId=${encodeURIComponent(targetPlayerId)}` : '';
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const fwd = new Request(`https://internal/internal/voice/spoiler-audio${targetQs}`, {
        method: 'POST',
        headers: {
          Authorization: req.headers.get('Authorization') || '',
          'Content-Type': req.headers.get('Content-Type') || 'application/octet-stream',
        },
        body: req.body,
      });
      const res = await stub.fetch(fwd);
      return withCors(res, cors);
    }

    // Reserve a unique room code for WebSocket room creation
    if (p === '/api/rooms/new-code' && req.method === 'GET') {
      return withCors(
        new Response(JSON.stringify({ ok: true, code: generateRoomCode() }), {
          headers: { 'Content-Type': 'application/json' },
        }),
        cors
      );
    }

    // WebSocket gateway -> per-room Durable Object
    if (p === '/ws') {
      const code = (url.searchParams.get('room') || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(code)) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'Invalid room code.' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          }),
          cors
        );
      }
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(req);
    }

    // Delegate Auth, Friends, Invites, Expo Push, and Public Rooms to SocialDurableObject
    if (
      p === '/api/rooms/public' ||
      p.startsWith('/api/auth/') ||
      p.startsWith('/api/friends')
    ) {
      const stub = env.SOCIAL.get(env.SOCIAL.idFromName('global'));
      const res = await stub.fetch(req);
      return withCors(res, cors);
    }

    return withCors(
      new Response(JSON.stringify({ ok: false, error: 'Not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
      cors
    );
  },
};
