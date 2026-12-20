import { getServerUrl } from './config';

const CF_BACKUP_URL = (
  process.env.EXPO_PUBLIC_CF_WORKER_URL ||
  'https://chaos-cf-worker.habiburrahman-1-chowdhury.workers.dev'
)
  .trim()
  .replace(/\/+$/, '');

export type BackendKind = 'render' | 'cloudflare';

let activeKind: BackendKind = 'render';
let resolvedUrl: string | null = null;
let probePromise: Promise<string> | null = null;
const listeners: Array<(kind: BackendKind, url: string) => void> = [];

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

async function isHealthyJson(url: string, timeoutMs = 4500): Promise<boolean> {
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
    const json = (await res.json()) as { ok?: boolean };
    return json?.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks Primary (Render) first. If Render is out of monthly hours
 * (503 / suspended HTML / unreachable), automatically fails over to
 * Cloudflare Workers. Next month when Render resets, switches right back!
 */
export async function probeAndResolveBackend(force = false): Promise<string> {
  const primaryUrl = getServerUrl();
  if (!CF_BACKUP_URL) {
    setActive('render', primaryUrl);
    return primaryUrl;
  }
  if (probePromise && !force) return probePromise;

  probePromise = (async () => {
    const renderOk = await isHealthyJson(primaryUrl, 4500);
    if (renderOk) {
      setActive('render', primaryUrl);
      return primaryUrl;
    }
    const cfOk = await isHealthyJson(CF_BACKUP_URL, 5000);
    if (cfOk) {
      setActive('cloudflare', CF_BACKUP_URL);
      return CF_BACKUP_URL;
    }
    return getActiveBackendUrl();
  })();

  try {
    return await probePromise;
  } finally {
    probePromise = null;
  }
}
