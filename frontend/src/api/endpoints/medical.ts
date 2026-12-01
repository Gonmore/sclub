import { apiFetch } from '@/api/client';

export const medicalApi = {
  profile: (clubId: string, athleteId: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/medical/profile`),
  saveProfile: (clubId: string, athleteId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/athletes/${athleteId}/medical/profile`, { method: 'PUT', body: JSON.stringify(body) }),
  summary: (clubId: string, athleteId: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/medical/summary`),
  injuries: (clubId: string, athleteId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/medical/injuries`),
  addInjury: (clubId: string, athleteId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/athletes/${athleteId}/medical/injuries`, { method: 'POST', body: JSON.stringify(body) }),
};