import { apiFetch } from '@/api/client';

export type AttendanceSession = { id: string; title: string; status: string; scheduledStart: string; scheduledEnd: string; eventType: string; divisionIds?: string[]; scheduleId?: string | null; locationId?: string | null; locationName?: string | null; locationLat?: string | number | null; locationLng?: string | number | null; geofenceRadiusMeters?: number | null; venueId?: string | null; };
export type AttendanceLocation = { id: string; name: string; locationLat: string | number; locationLng: string | number; geofenceRadiusMeters: number; isActive: boolean };

export const attendanceApi = {
  sessions: (clubId: string) => apiFetch<AttendanceSession[]>(`/api/v1/clubs/${clubId}/attendance/sessions`),
  createSession: (clubId: string, body: any) => apiFetch<AttendanceSession>(`/api/v1/clubs/${clubId}/attendance/sessions`, { method: 'POST', body: JSON.stringify(body) }),
  updateSession: (clubId: string, id: string, body: any) => apiFetch<AttendanceSession>(`/api/v1/clubs/${clubId}/attendance/sessions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  open: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/attendance/sessions/${id}/open`, { method: 'POST' }),
  close: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/attendance/sessions/${id}/close`, { method: 'POST' }),
  live: (clubId: string, id: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/attendance/sessions/${id}/live`),
  records: (clubId: string, id: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/attendance/sessions/${id}/records`),
  putRecord: (clubId: string, id: string, athleteId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/attendance/sessions/${id}/records/${athleteId}`, { method: 'PUT', body: JSON.stringify(body) }),
  schedules: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/attendance/schedules`),
  createSchedule: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/attendance/schedules`, { method: 'POST', body: JSON.stringify(body) }),
  updateSchedule: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/attendance/schedules/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deactivateSchedule: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/attendance/schedules/${id}/deactivate`, { method: 'POST' }),
  requests: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/attendance/requests`),
  locations: (clubId: string) => apiFetch<AttendanceLocation[]>(`/api/v1/clubs/${clubId}/attendance/locations`),
  createLocation: (clubId: string, body: any) => apiFetch<AttendanceLocation>(`/api/v1/clubs/${clubId}/attendance/locations`, { method: 'POST', body: JSON.stringify(body) }),
  approve: (clubId: string, id: string) => apiFetch(`/api/v1/clubs/${clubId}/attendance/requests/${id}/approve`, { method: 'POST', body: JSON.stringify({}) }),
  reject: (clubId: string, id: string, note: string) => apiFetch(`/api/v1/clubs/${clubId}/attendance/requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ note }) }),
  justifyLink: (clubId: string) => apiFetch<{ url: string }>(`/api/v1/clubs/${clubId}/attendance/justify-link`),
};