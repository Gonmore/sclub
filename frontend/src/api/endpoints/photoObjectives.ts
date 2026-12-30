import { apiFetch } from '@/api/client';

export type PhotoObjective = {
  id: string;
  clubId: string;
  divisionId: string | null;
  scope: 'club' | 'division' | 'athlete';
  kind: 'image' | 'document';
  code: string;
  name: string;
  description: string | null;
  targetCount: number;
  sortOrder: number;
  isActive: boolean;
  current?: number;
  target?: number;
  totalAthletes?: number;
  completedAthletes?: number;
};

export const photoObjectivesApi = {
  list: (clubId: string, params?: { divisionId?: string; scope?: string; athleteId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.divisionId) qs.set('divisionId', params.divisionId);
    if (params?.scope) qs.set('scope', params.scope);
    if (params?.athleteId) qs.set('athleteId', params.athleteId);
    const q = qs.toString();
    return apiFetch<PhotoObjective[]>(`/api/v1/clubs/${clubId}/photo-objectives${q ? '?' + q : ''}`);
  },
  create: (clubId: string, body: any) => apiFetch<PhotoObjective>(`/api/v1/clubs/${clubId}/photo-objectives`, { method: 'POST', body: JSON.stringify(body) }),
  update: (clubId: string, id: string, body: any) => apiFetch<PhotoObjective>(`/api/v1/clubs/${clubId}/photo-objectives/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (clubId: string, id: string) => apiFetch<void>(`/api/v1/clubs/${clubId}/photo-objectives/${id}`, { method: 'DELETE' }),
  linkFile: (clubId: string, id: string, fileId: string, athleteId?: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/photo-objectives/${id}/files`, { method: 'POST', body: JSON.stringify({ fileId, athleteId }) }),
  unlinkFile: (clubId: string, id: string, fileId: string) => apiFetch<void>(`/api/v1/clubs/${clubId}/photo-objectives/${id}/files/${fileId}`, { method: 'DELETE' }),
  files: (clubId: string, id: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/photo-objectives/${id}/files`),
};
