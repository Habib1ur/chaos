import { getActiveBackendUrl, probeAndResolveBackend } from './backendResolver';
import { getStoredItem } from './storage';

export const AUTH_TOKEN_KEY = 'chaos_auth_token';

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getStoredItem(AUTH_TOKEN_KEY);
  let baseUrl = getActiveBackendUrl();

  const doFetch = (url: string) =>
    fetch(`${url}${path}`, {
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
    if (res.status >= 502 && res.status <= 504) {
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

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}
