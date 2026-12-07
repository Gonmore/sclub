import { apiFetch } from '@/api/client';

export type Season = { id: string; name: string; status: string; startsOn: string; endsOn: string };
export type Competition = { id: string; name: string; format: string; status: string; seasonId: string; divisionId: string; prizes?: { position: number; sporting: string | null; economic: string | null }[]; relegations?: { directTo: number; indirectTo: number | null } | null; teamCount?: number | null; groupCount?: number | null; qualifiers?: number | null };
export type Match = { id: string; competitionId: string; stageId?: string | null; matchday?: number | null; homeTeamId: string; awayTeamId: string; status: string; homeScore?: number | null; awayScore?: number | null };

export const competitionsApi = {
  seasons: (clubId: string) => apiFetch<Season[]>(`/api/v1/clubs/${clubId}/seasons`),
  createSeason: (clubId: string, body: any) => apiFetch<Season>(`/api/v1/clubs/${clubId}/seasons`, { method: 'POST', body: JSON.stringify(body) }),
  updateSeason: (clubId: string, id: string, body: any) => apiFetch<Season>(`/api/v1/clubs/${clubId}/seasons/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  activateSeason: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/seasons/${id}/activate`, { method: 'POST' }),
  opponents: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/opponents`),
  createOpponent: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/opponents`, { method: 'POST', body: JSON.stringify(body) }),
  updateOpponent: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/opponents/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addRival: (clubId: string, compId: string, opponentId: string) => apiFetch(`/api/v1/clubs/${clubId}/competitions/${compId}/rivals`, { method: 'POST', body: JSON.stringify({ opponentId }) }),
  copyRivals: (clubId: string, compId: string, fromCompetitionId: string) => apiFetch(`/api/v1/clubs/${clubId}/competitions/${compId}/rivals/copy`, { method: 'POST', body: JSON.stringify({ fromCompetitionId }) }),
  relegate: (clubId: string, compId: string, teamId: string) => apiFetch(`/api/v1/clubs/${clubId}/competitions/${compId}/rivals/${teamId}/relegate`, { method: 'POST' }),
  promote: (clubId: string, compId: string, opponentId: string) => apiFetch(`/api/v1/clubs/${clubId}/competitions/${compId}/rivals/promote`, { method: 'POST', body: JSON.stringify({ opponentId }) }),
  list: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<Competition[]>(`/api/v1/clubs/${clubId}/competitions?${qs}`);
  },
  create: (clubId: string, body: any) => apiFetch<any>(`/api/v1/clubs/${clubId}/competitions`, { method: 'POST', body: JSON.stringify(body) }),
  update: (clubId: string, id: string, body: any) => apiFetch<Competition>(`/api/v1/clubs/${clubId}/competitions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  detail: (clubId: string, id: string) => apiFetch<{ competition: Competition; stages: any[]; teams: any[] }>(`/api/v1/clubs/${clubId}/competitions/${id}`),
  generateFixtures: (clubId: string, id: string, body: any) => apiFetch<{ created: number }>(`/api/v1/clubs/${clubId}/competitions/${id}/fixtures/generate`, { method: 'POST', body: JSON.stringify(body) }),
  matches: (clubId: string, compId: string) => apiFetch<Match[]>(`/api/v1/clubs/${clubId}/matches?competitionId=${compId}`),
  standings: (clubId: string, compId: string, stageId?: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/competitions/${compId}/standings${stageId ? `?stageId=${stageId}` : ''}`),
  result: (clubId: string, matchId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/matches/${matchId}/result`, { method: 'POST', body: JSON.stringify(body) }),
  createMatch: (clubId: string, compId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/competitions/${compId}/matches`, { method: 'POST', body: JSON.stringify(body) }),
  setMatchdayStatus: (clubId: string, compId: string, md: number, status: string) => apiFetch(`/api/v1/clubs/${clubId}/competitions/${compId}/matchdays/${md}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
};