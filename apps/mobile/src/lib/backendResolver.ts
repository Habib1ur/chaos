import { getServerUrl, hasCustomServerUrl } from './config';

const CF_PRIMARY_URL = (
  process.env.EXPO_PUBLIC_CF_WORKER_URL ||
  'https://chaos-cf-worker.habiburrahman-1-chowdhury.workers.dev'
)
  .trim()
  .replace(/\/+$/, '');

const RENDER_BACKUP_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  process.env.EXPO_PUBLIC_SOCKET_URL ||
  'https://chaos-xagx.onrender.com'
)
  .trim()
  .replace(/\/+$/, '');

export type BackendKind = 'render' | 'cloudflare';

const MIN_RENDER_API_VERSION = 2;

function isLocalDevUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
    url
  );
}

let activeKind: BackendKind = isLocalDevUrl(getServerUrl()) ? 'render' : 'cloudflare';
let resolvedUrl: string | null = null;
let probePromise: Promise<string> | null = null;
const listeners: Array<(kind: BackendKind, url: string) => void> = [];

export function hasResolvedBackend(): boolean {
  return resolvedUrl !== null;
}

export function getActiveBackendKind(): BackendKind {
  return activeKind;
}

export function getActiveBackendUrl(): string {
  if (resolvedUrl) return resolvedUrl;
  const configured = getServerUrl();
  if (isLocalDevUrl(configured) || hasCustomServerUrl()) {
    return configured;
  }
  return CF_PRIMARY_URL || configured;
}

export function resetResolvedBackend(): void {
  resolvedUrl = null;
  activeKind = isLocalDevUrl(getServerUrl()) ? 'render' : 'cloudflare';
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

async function probeHealth(
  url: string,
  timeoutMs = 4500,
  requireFullRenderCapabilities = false
): Promise<{ ok: boolean; kind: BackendKind }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, kind: 'render' };
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return { ok: false, kind: 'render' };
    const json = (await res.json()) as HealthResponse;
    if (json?.ok !== true) return { ok: false, kind: 'render' };
    if (json.service === 'chaos-cf-worker') {
      return { ok: true, kind: 'cloudflare' };
    }
    if (!requireFullRenderCapabilities) {
      return { ok: true, kind: 'render' };
    }
    const ready =
      typeof json.apiVersion === 'number' &&
      json.apiVersion >= MIN_RENDER_API_VERSION &&
      json.supabaseAuth === true;
    return { ok: ready, kind: 'render' };
  } catch {
    return { ok: false, kind: 'render' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks Primary (Cloudflare Workers) first. If Cloudflare is unreachable,
 * automatically fails over to Render. Local dev and explicit custom server URLs
 * are respected first when configured.
 */
export async function probeAndResolveBackend(force = false): Promise<string> {
  const configuredUrl = getServerUrl();
  const localDev = isLocalDevUrl(configuredUrl);
  const customOverride =
    hasCustomServerUrl() &&
    configuredUrl !== CF_PRIMARY_URL &&
    configuredUrl !== RENDER_BACKUP_URL;

  if (probePromise && !force) return probePromise;

  const currentProbe = (async () => {
    if (localDev || customOverride) {
      const customCheck = await probeHealth(configuredUrl, 4500, false);
      if (customCheck.ok) {
        setActive(customCheck.kind, configuredUrl);
        return configuredUrl;
      }
    }

    if (CF_PRIMARY_URL) {
      const cfCheck = await probeHealth(CF_PRIMARY_URL, 4500, false);
      if (cfCheck.ok) {
        setActive('cloudflare', CF_PRIMARY_URL);
        return CF_PRIMARY_URL;
      }
    }

    if (RENDER_BACKUP_URL && RENDER_BACKUP_URL !== CF_PRIMARY_URL) {
      const renderReady = await probeHealth(RENDER_BACKUP_URL, 5000, true);
      if (renderReady.ok) {
        setActive('render', RENDER_BACKUP_URL);
        return RENDER_BACKUP_URL;
      }
      const renderBasic = await probeHealth(RENDER_BACKUP_URL, 3000, false);
      if (renderBasic.ok) {
        setActive('render', RENDER_BACKUP_URL);
        return RENDER_BACKUP_URL;
      }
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
  const configuredUrl = getServerUrl();
  if (isLocalDevUrl(configuredUrl)) return null;

  const currentUrl = getActiveBackendUrl();
  if (currentUrl === CF_PRIMARY_URL) {
    if (!RENDER_BACKUP_URL || RENDER_BACKUP_URL === CF_PRIMARY_URL) return null;
    const renderReady = await probeHealth(RENDER_BACKUP_URL, 5000, true);
    if (renderReady.ok) {
      setActive('render', RENDER_BACKUP_URL);
      return RENDER_BACKUP_URL;
    }
    const renderBasic = await probeHealth(RENDER_BACKUP_URL, 3000, false);
    if (renderBasic.ok) {
      setActive('render', RENDER_BACKUP_URL);
      return RENDER_BACKUP_URL;
    }
    return null;
  }

  if (CF_PRIMARY_URL) {
    const cfCheck = await probeHealth(CF_PRIMARY_URL, 4500, false);
    if (cfCheck.ok) {
      setActive('cloudflare', CF_PRIMARY_URL);
      return CF_PRIMARY_URL;
    }
  }
  return null;
}