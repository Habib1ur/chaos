import {
  failoverToBackupBackend,
  getActiveBackendUrl,
  hasResolvedBackend,
  probeAndResolveBackend,
} from './backendResolver';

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
  let baseUrl = hasResolvedBackend() ? getActiveBackendUrl() : await probeAndResolveBackend();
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
        throw new ApiError('Could not reach CHAOS server.', 503);
      }
    } else if (firstRes && firstWasJson) {
      res = firstRes;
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