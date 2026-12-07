import { apiFetch } from '@/api/client';

export const filesApi = {
  presign: (body: { purpose: string; clubId?: string; fileName: string; mimeType: string; sizeBytes: number }) =>
    apiFetch<{ fileId: string; uploadUrl: string; method: string; headers: Record<string, string>; expiresAt: string }>('/api/v1/files/presign', { method: 'POST', body: JSON.stringify(body) }),
  confirm: (id: string) => apiFetch(`/api/v1/files/${id}/confirm`, { method: 'POST' }),
  url: (id: string) => apiFetch<{ url: string; expiresAt: string }>(`/api/v1/files/${id}/url`),
};

export async function uploadFile(file: File, body: { purpose: string; clubId?: string }): Promise<string> {
  const p = await filesApi.presign({ purpose: body.purpose, clubId: body.clubId, fileName: file.name, mimeType: file.type, sizeBytes: file.size });
  await fetch(p.uploadUrl, { method: 'PUT', headers: p.headers, body: file });
  await filesApi.confirm(p.fileId);
  return p.fileId;
}