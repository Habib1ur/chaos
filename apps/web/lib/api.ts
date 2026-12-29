import { getActiveBackendUrl, probeAndResolveBackend } from './backendResolver';

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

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
      signal: options.signal ?? (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(10_000) : undefined),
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
      throw new ApiError('Could not reach CHAOS server.', 503);
    }
  }

  let data: { error?: string } | null = null;
  if (res.status !== 204) {
    const text = await res.text().catch(() => '');
    if (text) {
      try {
        data = JSON.parse(text) as { error?: string };
      } catch {
        data = null;
      }
    }
  }

  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return (data ?? ({} as T)) as T;
}
