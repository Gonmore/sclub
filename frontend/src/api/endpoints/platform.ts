import { apiFetch } from '@/api/client';

export type Tenant = { id: string; name: string; slug: string; status: string; maxClubs: number; maxModulesPerClub: number; clubModuleLimits?: { maxModules: number }[]; currency: string; timezone: string; locale: string; contactEmail?: string | null; createdAt?: string; usage?: { clubsUsed: number } };

export const platformApi = {
  listTenants: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') qs.set(k, String(v)); });
    return apiFetch<{ data: Tenant[]; meta: { page: number; pageSize: number; total: number } }>(`/api/v1/platform/tenants?${qs.toString()}`);
  },
  createTenant: (body: any) => apiFetch('/api/v1/platform/tenants', { method: 'POST', body: JSON.stringify(body) }),
  getTenant: (id: string) => apiFetch(`/api/v1/platform/tenants/${id}`),
  patchTenant: (id: string, body: any) => apiFetch(`/api/v1/platform/tenants/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addAdmin: (id: string, body: any) => apiFetch(`/api/v1/platform/tenants/${id}/admins`, { method: 'POST', body: JSON.stringify(body) }),
};
