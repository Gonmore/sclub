import { apiFetch } from '@/api/client';

export const reportsApi = {
  tabs: (clubId: string) => apiFetch<{ key: string; label: string }[]>(`/api/v1/clubs/${clubId}/reports/tabs`),
  base: (clubId: string, tab: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<{ headers: string[]; rows: any[][] }>(`/api/v1/clubs/${clubId}/reports/base/${tab}?${qs}`);
  },
  csvUrl: (clubId: string, tab: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    qs.set('format', 'csv');
    return `${import.meta.env.VITE_API_BASE_URL}/api/v1/clubs/${clubId}/reports/base/${tab}?${qs}`;
  },
  attendance: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<{ headers: string[]; rows: any[][] }>(`/api/v1/clubs/${clubId}/reports/attendance?${qs}`);
  },
  attendanceCsvUrl: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    qs.set('format', 'csv');
    return `${import.meta.env.VITE_API_BASE_URL}/api/v1/clubs/${clubId}/reports/attendance?${qs}`;
  },
  finance: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<{ headers: string[]; rows: any[][] }>(`/api/v1/clubs/${clubId}/reports/finance?${qs}`);
  },
  history: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<{ headers: string[]; rows: any[][] }>(`/api/v1/clubs/${clubId}/reports/history?${qs}`);
  },
  financeCsvUrl: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    qs.set('format', 'csv');
    return `${import.meta.env.VITE_API_BASE_URL}/api/v1/clubs/${clubId}/reports/finance?${qs}`;
  },
  historyCsvUrl: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    qs.set('format', 'csv');
    return `${import.meta.env.VITE_API_BASE_URL}/api/v1/clubs/${clubId}/reports/history?${qs}`;
  },
};