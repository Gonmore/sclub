import { env } from '@/config/env';
import { useAuthStore } from '@/stores/auth.store';

export type ApiError = { error: { code: string; message: string; details?: any; requestId?: string } };

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const res = await fetch(`${env.VITE_API_BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return null;
      const data = await res.json();
      useAuthStore.getState().setAccessToken(data.accessToken);
      return data.accessToken as string;
    })().finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const token = useAuthStore.getState().accessToken;
  const headers = new Headers(init.headers);
  const hasAuth = headers.has('Authorization');
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json');
  if (token && !hasAuth) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${env.VITE_API_BASE_URL}${path}`, { ...init, headers, credentials: 'include' });
  if (res.status === 401 && retry && !hasAuth) {
    const next = await refreshAccessToken();
    if (next) return apiFetch<T>(path, init, false);
    useAuthStore.getState().clear();
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const err = new Error(data?.error?.message || 'Request failed') as Error & { status?: number; data?: any };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}
