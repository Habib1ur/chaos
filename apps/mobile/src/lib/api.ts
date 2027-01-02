import {
  failoverToBackupBackend,
  getActiveBackendUrl,
  hasResolvedBackend,
  probeAndResolveBackend,
} from './backendResolver';
import { getStoredItem } from './storage';

export const AUTH_TOKEN_KEY = 'chaos_auth_token';

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: options.signal ?? controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getStoredItem(AUTH_TOKEN_KEY);
  let baseUrl = hasResolvedBackend() ? getActiveBackendUrl() : await probeAndResolveBackend();

  const doFetch = (url: string) =>
    fetchWithTimeout(`${url}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });

  let res: Response;
  let firstRes: Response | null = null;
  let firstWasJson = false;
  try {
    const candidate = await doFetch(baseUrl);
    const ct = candidate.headers.get('content-type') || '';
    const isJson = candidate.status === 204 || ct.includes('application/json');
    if (candidate.status >= 500 || !isJson) {
      firstRes = candidate;
      firstWasJson = isJson;
      throw new Error(`Upstream unavailable (${candidate.status})`);
    }
    res = candidate;
  } catch {
    let resolved = await probeAndResolveBackend(true);
    if (resolved === baseUrl) {
      const backup = await failoverToBackupBackend();
      if (backup) resolved = backup;
    }
    if (resolved !== baseUrl) {
      baseUrl = resolved;
      try {
        res = await doFetch(baseUrl);
      } catch {
        throw new Error('Could not reach CHAOS server.');
      }
    } else if (firstRes && firstWasJson) {
      res = firstRes;
    } else {
      throw new Error('Could not reach CHAOS server.');
    }
  }

  let data: (T & { error?: string }) | null = null;
  if (res.status !== 204) {
    const text = await res.text().catch(() => '');
    if (text) {
      try {
        data = JSON.parse(text) as T & { error?: string };
      } catch {
        data = null;
      }
    }
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return (data ?? ({} as T)) as T;
}