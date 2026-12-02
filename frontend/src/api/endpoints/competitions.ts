import { apiFetch } from '@/api/client';

export type Season = { id: string; name: string; status: string; startsOn: string; endsOn: string };
export type Competition = { id: string; name: string; format: string; status: string; seasonId: string; divisionId: string };
export type Match = { id: string; competitionId: string; stageId?: string | null; matchday?: number | null; homeTeamId: string; awayTeamId: string; status: string; homeScore?: number | null; awayScore?: number | null };

export const competitionsApi = {
  seasons: (clubId: string) => apiFetch<Season[]>(`/api/v1/clubs/${clubId}/seasons`),
  createSeason: (clubId: string, body: any) => apiFetch<Season>(`/api/v1/clubs/${clubId}/seasons`, { method: 'POST', body: JSON.stringify(body) }),
  activateSeason: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/seasons/${id}/activate`, { method: 'POST' }),
  opponents: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/opponents`),
  createOpponent: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/opponents`, { method: 'POST', body: JSON.stringify(body) }),
  list: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<Competition[]>(`/api/v1/clubs/${clubId}/competitions?${qs}`);
  },
  create: (clubId: string, body: any) => apiFetch<any>(`/api/v1/clubs/${clubId}/competitions`, { method: 'POST', body: JSON.stringify(body) }),
  detail: (clubId: string, id: string) => apiFetch<{ competition: Competition; stages: any[]; teams: any[] }>(`/api/v1/clubs/${clubId}/competitions/${id}`),
  generateFixtures: (clubId: string, id: string, body: any) => apiFetch<{ created: number }>(`/api/v1/clubs/${clubId}/competitions/${id}/fixtures/generate`, { method: 'POST', body: JSON.stringify(body) }),
  matches: (clubId: string, compId: string) => apiFetch<Match[]>(`/api/v1/clubs/${clubId}/matches?competitionId=${compId}`),
  standings: (clubId: string, compId: string, stageId?: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/competitions/${compId}/standings${stageId ? `?stageId=${stageId}` : ''}`),
  result: (clubId: string, matchId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/matches/${matchId}/result`, { method: 'POST', body: JSON.stringify(body) }),
};