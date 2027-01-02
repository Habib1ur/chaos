import { getServerUrl } from './config';

const CF_BACKUP_URL = (
  process.env.EXPO_PUBLIC_CF_WORKER_URL ||
  'https://chaos-cf-worker.habiburrahman-1-chowdhury.workers.dev'
)
  .trim()
  .replace(/\/+$/, '');

export type BackendKind = 'render' | 'cloudflare';

const MIN_PRIMARY_API_VERSION = 2;

let activeKind: BackendKind = 'render';
let resolvedUrl: string | null = null;
let probePromise: Promise<string> | null = null;
const listeners: Array<(kind: BackendKind, url: string) => void> = [];

function isLocalDevUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
    url
  );
}

export function hasResolvedBackend(): boolean {
  return resolvedUrl !== null;
}

export function getActiveBackendKind(): BackendKind {
  return activeKind;
}

export function getActiveBackendUrl(): string {
  return resolvedUrl || getServerUrl();
}

export function resetResolvedBackend(): void {
  resolvedUrl = null;
  activeKind = 'render';
}

export function onBackendChanged(cb: (kind: BackendKind, url: string) => void): () => void {
  listeners.push(cb);
  return () => {
    const idx = listeners.indexOf(cb);
    if (idx >= 0) listeners.splice(idx, 1);
  };
}

function setActive(kind: BackendKind, url: string): void {
  const changed = resolvedUrl !== url || activeKind !== kind;
  activeKind = kind;
  resolvedUrl = url;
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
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
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks Primary (Render) first. If Render is unreachable, out of monthly hours,
 * running an outdated build, or missing Supabase Auth configuration, automatically
 * fails over to Cloudflare Workers. Once Render is updated and ready, switches right back!
 */
export async function probeAndResolveBackend(force = false): Promise<string> {
  const primaryUrl = getServerUrl();
  if (!CF_BACKUP_URL) {
    setActive('render', primaryUrl);
    return primaryUrl;
  }
  if (primaryUrl === CF_BACKUP_URL) {
    setActive('cloudflare', CF_BACKUP_URL);
    return CF_BACKUP_URL;
  }
  if (probePromise && !force) return probePromise;

  const currentProbe = (async () => {
    const localDev = isLocalDevUrl(primaryUrl);
    const renderOk = await isHealthyJson(primaryUrl, 4500, !localDev);
    if (renderOk) {
      setActive('render', primaryUrl);
      return primaryUrl;
    }
    const cfOk = await isHealthyJson(CF_BACKUP_URL, 5000, false);
    if (cfOk) {
      setActive('cloudflare', CF_BACKUP_URL);
      return CF_BACKUP_URL;
    }
    if (!localDev && (await isHealthyJson(primaryUrl, 2500, false))) {
      setActive('render', primaryUrl);
      return primaryUrl;
    }
    return getActiveBackendUrl();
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
  if (!CF_BACKUP_URL) return null;
  const primaryUrl = getServerUrl();
  if (isLocalDevUrl(primaryUrl)) return null;
  if (getActiveBackendUrl() === CF_BACKUP_URL) return null;
  const cfOk = await isHealthyJson(CF_BACKUP_URL, 5000, false);
  if (cfOk) {
    setActive('cloudflare', CF_BACKUP_URL);
    return CF_BACKUP_URL;
  }
  return null;
}