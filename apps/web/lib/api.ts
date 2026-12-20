import { getActiveBackendUrl, probeAndResolveBackend } from './backendResolver';

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('chaos_auth_token') : null;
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

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Request failed');
  }
  return data as T;
}
