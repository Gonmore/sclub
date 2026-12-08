import { apiFetch } from '@/api/client';

export type InvItem = { id: string; sku: string; name: string; kind: string; qtyAvailable: number; qtyOnLoan: number; minStock: number; isLowStock?: boolean };

export const inventoryApi = {
  categories: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/inventory/categories`),
  createCategory: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/categories`, { method: 'POST', body: JSON.stringify(body) }),
  items: (clubId: string, params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return apiFetch<InvItem[]>(`/api/v1/clubs/${clubId}/inventory/items?${qs}`);
  },
  createItem: (clubId: string, body: any) => apiFetch<InvItem>(`/api/v1/clubs/${clubId}/inventory/items`, { method: 'POST', body: JSON.stringify(body) }),
  lotIn: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/items/${id}/lots`, { method: 'POST', body: JSON.stringify(body) }),
  writeOff: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/items/${id}/write-offs`, { method: 'POST', body: JSON.stringify(body) }),
  loan: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/items/${id}/loans`, { method: 'POST', body: JSON.stringify(body) }),
  returnLoan: (clubId: string, loanId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/loans/${loanId}/returns`, { method: 'POST', body: JSON.stringify(body) }),
  permanent: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/items/${id}/permanent-deliveries`, { method: 'POST', body: JSON.stringify(body) }),
  adjust: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/items/${id}/adjustments`, { method: 'POST', body: JSON.stringify(body) }),
  maintenance: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/items/${id}/maintenance`, { method: 'POST', body: JSON.stringify(body) }),
  bulk: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/bulk-deliveries`, { method: 'POST', body: JSON.stringify(body) }),
  movements: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/inventory/movements`),
  updateItem: (clubId: string, id: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/inventory/items/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  loans: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/inventory/loans`),
};