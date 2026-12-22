import { apiFetch } from '@/api/client';

export type Athlete = { id: string; firstName: string; lastName: string; documentNumber: string; birthDate: string; sex: string; email?: string | null; googleSub?: string | null; avatarUrl?: string | null; age?: number; status?: string; rosterEntry?: any; injuryStatus?: 'active' | 'recovery' | null; injuryLabel?: string | null };

export const athletesApi = {
  list: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<Athlete[]>(`/api/v1/clubs/${clubId}/athletes?${qs}`);
  },
  create: (clubId: string, body: any) => apiFetch<Athlete>(`/api/v1/clubs/${clubId}/athletes`, { method: 'POST', body: JSON.stringify(body) }),
  update: (clubId: string, id: string, body: any) => apiFetch<Athlete>(`/api/v1/clubs/${clubId}/athletes/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  lookup: (clubId: string, q: Record<string, string>) => {
    const qs = new URLSearchParams(q);
    return apiFetch<{ exists: boolean; athleteId?: string; inThisClub?: boolean }>(`/api/v1/clubs/${clubId}/athletes/lookup?${qs}`);
  },
  addToRoster: (clubId: string, athleteId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/athletes/${athleteId}/roster`, { method: 'POST', body: JSON.stringify(body) }),
  updateRoster: (clubId: string, rid: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/roster-entries/${rid}`, { method: 'PATCH', body: JSON.stringify(body) }),
};