import { apiFetch } from '@/api/client';

export type MatchSheet = { match: any; discipline: any; callups: any[]; events: any[]; stats: any[] };

export const historyApi = {
  sheet: (clubId: string, matchId: string) => apiFetch<MatchSheet>(`/api/v1/clubs/${clubId}/matches/${matchId}/sheet`),
  putCallups: (clubId: string, matchId: string, athletes: any[]) => apiFetch(`/api/v1/clubs/${clubId}/matches/${matchId}/callups`, { method: 'PUT', body: JSON.stringify({ athletes }) }),
  addEvent: (clubId: string, matchId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/matches/${matchId}/events`, { method: 'POST', body: JSON.stringify(body) }),
  athleteHistory: (clubId: string, athleteId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/athletes/${athleteId}/history`),
};