import { apiFetch } from '@/api/client';

export type Club = { id: string; name: string; slug: string; status: string; disciplineId: string; shortName?: string | null; logoFileId?: string | null; primaryColor?: string | null; secondaryColor?: string | null; city?: string | null; modules?: string[] };
export type Division = { id: string; name: string; branch: string; kind: string; categoryCode?: string | null; birthYearFrom?: number | null; birthYearTo?: number | null; isPaid?: boolean; monthlyFee?: string | null; sortOrder?: number; isActive: boolean };
export type ClubModule = { code: string; enabled: boolean; enabledAt?: string };

export const clubsApi = {
  list: (tenantId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<{ data: Club[]; meta: any; quota: { limit: number; used: number } }>(`/api/v1/tenants/${tenantId}/clubs?${qs}`);
  },
  create: (tenantId: string, body: any) => apiFetch<Club>(`/api/v1/tenants/${tenantId}/clubs`, { method: 'POST', body: JSON.stringify(body) }),
  update: (clubId: string, body: any) => apiFetch<Club>(`/api/v1/clubs/${clubId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  archive: (clubId: string) => apiFetch(`/api/v1/clubs/${clubId}/archive`, { method: 'POST' }),
  restore: (clubId: string) => apiFetch(`/api/v1/clubs/${clubId}/restore`, { method: 'POST' }),
  modules: (clubId: string) => apiFetch<{ modules: ClubModule[]; quota: { limit: number; used: number } }>(`/api/v1/clubs/${clubId}/modules`),
  enableModule: (clubId: string, code: string) => apiFetch(`/api/v1/clubs/${clubId}/modules/${code}`, { method: 'PUT' }),
  disableModule: (clubId: string, code: string) => apiFetch<void>(`/api/v1/clubs/${clubId}/modules/${code}`, { method: 'DELETE' }),
  divisions: (clubId: string) => apiFetch<Division[]>(`/api/v1/clubs/${clubId}/divisions`),
  createDivision: (clubId: string, body: any) => apiFetch<Division>(`/api/v1/clubs/${clubId}/divisions`, { method: 'POST', body: JSON.stringify(body) }),
  updateDivision: (clubId: string, id: string, body: any) => apiFetch<Division>(`/api/v1/clubs/${clubId}/divisions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  activateDivision: (clubId: string, id: string) => apiFetch<Division>(`/api/v1/clubs/${clubId}/divisions/${id}/activate`, { method: 'POST' }),
  deactivateDivision: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/divisions/${id}`, { method: 'DELETE' }),
};

export const disciplinesApi = {
  list: () => apiFetch<any[]>('/api/v1/disciplines'),
};