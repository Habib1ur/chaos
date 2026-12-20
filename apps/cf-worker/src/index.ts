import { GAME_CATALOG } from '@chaos/shared';
import { generateRoomCode } from './crypto';
import type { Env } from './types';

export { RoomDurableObject } from './roomDO';
export { SocialDurableObject } from './socialDO';

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.FRONTEND_URL || 'https://chaos.habib.ninja,http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowOrigin = !origin || allowed.includes(origin) ? origin || '*' : allowed[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  };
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

      // Enforce hard free-tier safety cap BEFORE calling Cloudflare Realtime API
      const isNewSession = p === '/api/sfu/sessions/new' && req.method === 'POST';
      const isTrackOp = p.endsWith('/tracks/new') && req.method === 'POST';
      const rawBody = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text();

      if (isNewSession || isTrackOp) {
        const isPull = Boolean(isTrackOp && rawBody && rawBody.includes('"remote"'));
        const stub = env.SOCIAL.get(env.SOCIAL.idFromName('global'));
        const recRes = await stub.fetch(
          isNewSession || isPull
            ? 'https://internal/internal/sfu/record'
            : 'https://internal/internal/sfu/quota',
          isNewSession || isPull
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: isNewSession ? 'session' : 'pull' }),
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

      const subPath = p.replace(/^\/api\/sfu/, ''); // e.g. /sessions/new, /sessions/:id/tracks/new, /sessions/:id/renegotiate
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
      if (!code || code.length < 4) {
        return withCors(
          new Response(JSON.stringify({ ok: false, error: 'Missing room code.' }), {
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
