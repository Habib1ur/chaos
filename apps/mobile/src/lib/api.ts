import { getActiveBackendUrl, probeAndResolveBackend } from './backendResolver';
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
  let baseUrl = getActiveBackendUrl();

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
  try {
    res = await doFetch(baseUrl);
    const ct = res.headers.get('content-type') || '';
    if (res.status >= 500 || (res.status !== 204 && !ct.includes('application/json'))) {
      throw new Error(`Upstream unavailable (${res.status})`);
    }
  } catch {
    const resolved = await probeAndResolveBackend(true);
    if (resolved !== baseUrl) {
      baseUrl = resolved;
      res = await doFetch(baseUrl);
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
