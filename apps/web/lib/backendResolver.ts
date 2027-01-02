'use client';

const PRIMARY_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
const CF_BACKUP_URL = (
  process.env.NEXT_PUBLIC_CF_WORKER_URL ||
  'https://chaos-cf-worker.habiburrahman-1-chowdhury.workers.dev'
)
  .trim()
  .replace(/\/+$/, '');

export type BackendKind = 'render' | 'cloudflare';

const MIN_PRIMARY_API_VERSION = 2;
const CACHE_KEY = 'chaos_active_backend_v2';
const CACHE_TTL_MS = 5 * 60 * 1000;

function isLocalDevUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
    url
  );
}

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
  requireFullCapabilities = false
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
    if (!requireFullCapabilities) return true;
    if (json.service === 'chaos-cf-worker') return true;
    return (
      typeof json.apiVersion === 'number' &&
      json.apiVersion >= MIN_PRIMARY_API_VERSION &&
      json.supabaseAuth === true
    );
  } catch {
    return false;
  }
}

/**
 * Always checks Primary (Render) first. If Render is unreachable, out of monthly hours,
 * running an outdated build, or missing Supabase Auth configuration, automatically switches
 * to Cloudflare Workers. Once Render is updated and ready, switches right back!
 */
export async function probeAndResolveBackend(force = false): Promise<string> {
  if (!CF_BACKUP_URL) {
    setActive('render', PRIMARY_URL);
    return PRIMARY_URL;
  }
  if (PRIMARY_URL === CF_BACKUP_URL) {
    setActive('cloudflare', CF_BACKUP_URL);
    return CF_BACKUP_URL;
  }
  if (!force) {
    const cached = readCachedBackend();
    if (cached) {
      setActive(cached.kind, cached.url);
      return cached.url;
    }
  }
  if (probePromise && !force) return probePromise;

  const currentProbe = (async () => {
    const localDev = isLocalDevUrl(PRIMARY_URL);
    const renderOk = await isHealthyJson(PRIMARY_URL, 4500, !localDev);
    if (renderOk) {
      setActive('render', PRIMARY_URL);
      return PRIMARY_URL;
    }
    const cfOk = await isHealthyJson(CF_BACKUP_URL, 5000, false);
    if (cfOk) {
      setActive('cloudflare', CF_BACKUP_URL);
      return CF_BACKUP_URL;
    }
    if (!localDev && (await isHealthyJson(PRIMARY_URL, 2500, false))) {
      setActive('render', PRIMARY_URL);
      return PRIMARY_URL;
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
  if (!CF_BACKUP_URL || isLocalDevUrl(PRIMARY_URL)) return null;
  if (activeUrl === CF_BACKUP_URL) return null;
  const cfOk = await isHealthyJson(CF_BACKUP_URL, 5000, false);
  if (cfOk) {
    setActive('cloudflare', CF_BACKUP_URL);
    return CF_BACKUP_URL;
  }
  return null;
}