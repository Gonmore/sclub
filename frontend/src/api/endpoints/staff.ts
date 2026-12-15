import { apiFetch } from '@/api/client';

export type StaffRole = { id: string; code: string; name: string; permissions: string[]; isSystem: boolean };
export type StaffMember = {
  id: string; firstName: string; lastName: string; email: string; isClubAdmin: boolean; status: string;
  assignments: { id: string; divisionId: string; staffRoleId: string; startsOn: string; endsOn?: string | null; isHead: boolean }[];
};

export const staffApi = {
  roles: (tenantId: string) => apiFetch<StaffRole[]>(`/api/v1/tenants/${tenantId}/staff-roles`),
  createRole: (tenantId: string, body: any) => apiFetch<StaffRole>(`/api/v1/tenants/${tenantId}/staff-roles`, { method: 'POST', body: JSON.stringify(body) }),
  updateRole: (tenantId: string, id: string, body: any) => apiFetch<StaffRole>(`/api/v1/tenants/${tenantId}/staff-roles/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  list: (clubId: string) => apiFetch<StaffMember[]>(`/api/v1/clubs/${clubId}/staff`),
  create: (clubId: string, body: any) => apiFetch<StaffMember>(`/api/v1/clubs/${clubId}/staff`, { method: 'POST', body: JSON.stringify(body) }),
  update: (clubId: string, id: string, body: any) => apiFetch<StaffMember>(`/api/v1/clubs/${clubId}/staff/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  assign: (clubId: string, id: string, body: { divisionId: string; staffRoleId: string; startsOn: string; isHead?: boolean }) => apiFetch<any>(`/api/v1/clubs/${clubId}/staff/${id}/assignments`, { method: 'POST', body: JSON.stringify(body) }),
  deactivate: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/staff/${id}/deactivate`, { method: 'POST' }),
};