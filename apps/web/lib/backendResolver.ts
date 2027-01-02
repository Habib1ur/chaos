'use client';

const CF_PRIMARY_URL = (
  process.env.NEXT_PUBLIC_CF_WORKER_URL ||
  'https://chaos-cf-worker.habiburrahman-1-chowdhury.workers.dev'
)
  .trim()
  .replace(/\/+$/, '');

const RENDER_BACKUP_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000')
  .trim()
  .replace(/\/+$/, '');

export type BackendKind = 'render' | 'cloudflare';

const MIN_RENDER_API_VERSION = 2;
const CACHE_KEY = 'chaos_active_backend_v3';
const CACHE_TTL_MS = 5 * 60 * 1000;

function isLocalDevUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
    url
  );
}

const PREFER_LOCAL_DEV =
  isLocalDevUrl(RENDER_BACKUP_URL) && !process.env.NEXT_PUBLIC_CF_WORKER_URL;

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
let activeUrl =
  initialCache?.url || (PREFER_LOCAL_DEV ? RENDER_BACKUP_URL : CF_PRIMARY_URL || RENDER_BACKUP_URL);
let activeKind: BackendKind =
  initialCache?.kind || (PREFER_LOCAL_DEV ? 'render' : 'cloudflare');
let resolvedOnce = initialCache !== null;
let probePromise: Promise<string> | null = null;
let listeners: Array<(kind: BackendKind, url: string) => void> = [];

export function hasResolvedBackend(): boolean {
  return resolvedOnce;
}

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
  resolvedOnce = true;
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

interface HealthResponse {
  ok?: boolean;
  service?: string;
  apiVersion?: number;
  supabaseAuth?: boolean;
}

async function isHealthyJson(
  url: string,
  timeoutMs = 4500,
  requireFullRenderCapabilities = false
): Promise<boolean> {
  try {
    const res = await fetch(`${url}/health`, {
      method: 'GET',
      mode: 'cors',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const json = (await res.json()) as HealthResponse;
    if (json?.ok !== true) return false;
    if (!requireFullRenderCapabilities) return true;
    if (json.service === 'chaos-cf-worker') return true;
    return (
      typeof json.apiVersion === 'number' &&
      json.apiVersion >= MIN_RENDER_API_VERSION &&
      json.supabaseAuth === true
    );
  } catch {
    return false;
  }
}

/**
 * Always checks Primary (Cloudflare Workers) first in production.
 * If Cloudflare is unreachable, automatically fails over to Render.
 * When Cloudflare is healthy again, switches right back!
 */
export async function probeAndResolveBackend(force = false): Promise<string> {
  if (!force) {
    const cached = readCachedBackend();
    if (cached) {
      setActive(cached.kind, cached.url);
      return cached.url;
    }
  }
  if (probePromise && !force) return probePromise;

  const currentProbe = (async () => {
    if (PREFER_LOCAL_DEV) {
      const localOk = await isHealthyJson(RENDER_BACKUP_URL, 3500, false);
      if (localOk) {
        setActive('render', RENDER_BACKUP_URL);
        return RENDER_BACKUP_URL;
      }
    }

    if (CF_PRIMARY_URL) {
      const cfOk = await isHealthyJson(CF_PRIMARY_URL, 4500, false);
      if (cfOk) {
        setActive('cloudflare', CF_PRIMARY_URL);
        return CF_PRIMARY_URL;
      }
    }

    if (RENDER_BACKUP_URL && RENDER_BACKUP_URL !== CF_PRIMARY_URL) {
      const localDev = isLocalDevUrl(RENDER_BACKUP_URL);
      const renderReady = await isHealthyJson(RENDER_BACKUP_URL, 5000, !localDev);
      if (renderReady) {
        setActive('render', RENDER_BACKUP_URL);
        return RENDER_BACKUP_URL;
      }
      if (!localDev && (await isHealthyJson(RENDER_BACKUP_URL, 3000, false))) {
        setActive('render', RENDER_BACKUP_URL);
        return RENDER_BACKUP_URL;
      }
    }

    return activeUrl;
  })();
  probePromise = currentProbe;

  try {
    return await currentProbe;
  } finally {
    if (probePromise === currentProbe) {
      probePromise = null;
    }
  }
}

export async function failoverToBackupBackend(): Promise<string | null> {
  if (PREFER_LOCAL_DEV) return null;

  if (activeUrl === CF_PRIMARY_URL) {
    if (!RENDER_BACKUP_URL || RENDER_BACKUP_URL === CF_PRIMARY_URL) return null;
    const renderReady = await isHealthyJson(RENDER_BACKUP_URL, 5000, true);
    if (renderReady) {
      setActive('render', RENDER_BACKUP_URL);
      return RENDER_BACKUP_URL;
    }
    if (await isHealthyJson(RENDER_BACKUP_URL, 3000, false)) {
      setActive('render', RENDER_BACKUP_URL);
      return RENDER_BACKUP_URL;
    }
    return null;
  }

  if (CF_PRIMARY_URL) {
    const cfOk = await isHealthyJson(CF_PRIMARY_URL, 4500, false);
    if (cfOk) {
      setActive('cloudflare', CF_PRIMARY_URL);
      return CF_PRIMARY_URL;
    }
  }
  return null;
}