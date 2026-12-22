import { apiFetch } from '@/api/client';

export type TenantMember = { id: string; userId: string; email: string; fullName: string; role: 'owner'|'admin'|'member'; isActive: boolean };

export const membersApi = {
  list: (tenantId: string) => apiFetch<TenantMember[]>(`/api/v1/tenants/${tenantId}/members`),
  add: (tenantId: string, body: { email: string; fullName: string; role: 'owner'|'admin'|'member'; password?: string }) =>
    apiFetch(`/api/v1/tenants/${tenantId}/members`, { method: 'POST', body: JSON.stringify(body) }),
  update: (tenantId: string, id: string, body: { role?: 'owner'|'admin'|'member'; isActive?: boolean }) =>
    apiFetch(`/api/v1/tenants/${tenantId}/members/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
};
