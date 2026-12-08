import { apiFetch } from '@/api/client';

export const healthApi = {
  overview: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<{ items: any[] }>(`/api/v1/clubs/${clubId}/health/athletes-overview?${qs}`);
  },
  measurements: (clubId: string, athleteId: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/health/measurements`),
  addMeasurement: (clubId: string, athleteId: string, body: any) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/health/measurements`, { method: 'POST', body: JSON.stringify(body) }),
  injuries: (clubId: string, athleteId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/health/injuries`),
  addInjury: (clubId: string, athleteId: string, body: any) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/health/injuries`, { method: 'POST', body: JSON.stringify(body) }),
  patchInjury: (clubId: string, athleteId: string, injuryId: string, body: any) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/health/injuries/${injuryId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  history: (clubId: string, athleteId: string) => apiFetch<{ items: any[] }>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/health/history`),
  injuryCatalog: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/health/catalog/injuries`),
  metrics: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/health/metrics`),
  createMetric: (clubId: string, body: any) => apiFetch<any>(`/api/v1/clubs/${clubId}/health/metrics`, { method: 'POST', body: JSON.stringify(body) }),
  tests: (clubId: string, athleteId: string) => apiFetch<{ items: any[] }>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/performance/tests`),
  addTests: (clubId: string, athleteId: string, body: any) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/performance/tests`, { method: 'POST', body: JSON.stringify(body) }),
  progress: (clubId: string, athleteId: string, metricKeys?: string[]) => {
    const qs = new URLSearchParams(); if (metricKeys?.length) qs.set('metricKeys', metricKeys.join(','));
    return apiFetch<{ items: any[] }>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/performance/progress?${qs}`);
  },
  sportsSummary: (clubId: string, athleteId: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/sports-summary`),
};
