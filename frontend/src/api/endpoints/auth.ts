import { apiFetch } from '@/api/client';

export type User = { id: string; email: string; fullName: string; isPlatformAdmin: boolean; mustChangePassword: boolean; isActive: boolean; avatarUrl?: string | null };
export type MeResponse = { user: User; isPlatformAdmin: boolean; mustChangePassword: boolean; memberships: Array<{ tenantId: string; tenantName: string; role: string; status: string }> };

export const authApi = {
  login: (body: { email: string; password: string }) => apiFetch<{ accessToken: string; expiresIn: number; user: User }>('/api/v1/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  refresh: () => apiFetch<{ accessToken: string; expiresIn: number }>('/api/v1/auth/refresh', { method: 'POST' }),
  logout: () => apiFetch<void>('/api/v1/auth/logout', { method: 'POST' }),
  me: () => apiFetch<MeResponse>('/api/v1/me'),
  changePassword: (body: { currentPassword?: string; newPassword: string }) => apiFetch<void>('/api/v1/auth/password', { method: 'POST', body: JSON.stringify(body) }),
  googleStartUrl: (returnTo = '/') => `${import.meta.env.VITE_API_BASE_URL}/api/v1/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`,
};
