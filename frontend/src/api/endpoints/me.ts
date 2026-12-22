import { apiFetch } from '@/api/client';

export type MeContextClub = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  city?: string | null;
  discipline: string;
  modules: string[];
  isClubAdmin: boolean;
  clubPerms: string[];
  divisions: { id: string; name: string; branch: string; kind: string; birthYearFrom?: number | null; birthYearTo?: number | null; isPaid?: boolean; monthlyFee?: string | null; perms: string[] }[];
};
export type MeContextTenant = {
  id: string;
  name: string;
  slug: string;
  role: string;
  status: string;
  locale?: string | null;
  currency?: string | null;
  timezone?: string | null;
  clubs: MeContextClub[];
};

export const meApi = {
  me: () => apiFetch<any>('/api/v1/me'),
  context: () => apiFetch<{ tenants: MeContextTenant[] }>('/api/v1/me/context'),
};