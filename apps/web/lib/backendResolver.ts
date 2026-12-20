'use client';

const PRIMARY_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
const CF_BACKUP_URL = (
  process.env.NEXT_PUBLIC_CF_WORKER_URL ||
  'https://chaos-cf-worker.habiburrahman-1-chowdhury.workers.dev'
)
  .trim()
  .replace(/\/+$/, '');

export type BackendKind = 'render' | 'cloudflare';

const CACHE_KEY = 'chaos_active_backend_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

function readCachedBackend(): { kind: BackendKind; url: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { kind: BackendKind; url: string; ts: number };
    if (Date.now() - parsed.ts < CACHE_TTL_MS && parsed.url) {
      return { kind: parsed.kind, url: parsed.url };
    }
  } catch {
    // ignore
  }
  return null;
}

const initialCache = readCachedBackend();
let activeUrl = initialCache?.url || PRIMARY_URL;
let activeKind: BackendKind = initialCache?.kind || 'render';
let probePromise: Promise<string> | null = null;
let listeners: Array<(kind: BackendKind, url: string) => void> = [];

export function getActiveBackendUrl(): string {
  return activeUrl;
}

export function getActiveBackendKind(): BackendKind {
  return activeKind;
}

export function onBackendChanged(cb: (kind: BackendKind, url: string) => void): () => void {
  listeners.push(cb);
  return () => {
    listeners = listeners.filter((l) => l !== cb);
  };
}

function setActive(kind: BackendKind, url: string): void {
  const changed = activeUrl !== url || activeKind !== kind;
  activeKind = kind;
  activeUrl = url;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ kind, url, ts: Date.now() }));
    } catch {
      // ignore
    }
  }
  if (changed) {
    for (const cb of listeners) {
      try {
        cb(kind, url);
      } catch {
        // ignore
      }
    }
  }
}

async function isHealthyJson(url: string, timeoutMs = 4500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}/health`, {
      method: 'GET',
      mode: 'cors',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const json = (await res.json()) as { ok?: boolean };
    return json?.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Always checks Primary (Render) first. If Render is out of monthly hours
 * (503 / suspended HTML / unreachable), automatically switches to Cloudflare Workers.
 * Next month when Render resets and returns `{ ok: true }`, switches right back!
 */
export async function probeAndResolveBackend(force = false): Promise<string> {
  if (!CF_BACKUP_URL) return PRIMARY_URL;
  if (!force) {
    const cached = readCachedBackend();
    if (cached) {
      setActive(cached.kind, cached.url);
      return cached.url;
    }
  }
  if (probePromise && !force) return probePromise;

  probePromise = (async () => {
    const renderOk = await isHealthyJson(PRIMARY_URL, 4500);
    if (renderOk) {
      setActive('render', PRIMARY_URL);
      return PRIMARY_URL;
    }
    const cfOk = await isHealthyJson(CF_BACKUP_URL, 5000);
    if (cfOk) {
      setActive('cloudflare', CF_BACKUP_URL);
      return CF_BACKUP_URL;
    }
    return activeUrl;
  })();

  try {
    return await probePromise;
  } finally {
    probePromise = null;
  }
}
