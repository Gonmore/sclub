import { apiFetch } from '@/api/client';

export type FeeCharge = { id: string; athleteId: string; athleteName?: string | null; divisionId?: string; divisionName?: string | null; period: string; baseAmount: string; discountAmount: string; amountDue: string; amountPaid: string; dueDate: string; status: string };

export const financeApi = {
  dashboard: (clubId: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/finance/dashboard`),
  feePlans: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/fee-plans`),
  createFeePlan: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/fee-plans`, { method: 'POST', body: JSON.stringify(body) }),
  generateCharges: (clubId: string, period: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/finance/fee-charges/generate`, { method: 'POST', body: JSON.stringify({ period }) }),
  charges: (clubId: string, period: string, divisionId?: string) => apiFetch<{ data: FeeCharge[]; summary: any }>(`/api/v1/clubs/${clubId}/finance/fee-charges?period=${period}${divisionId ? `&divisionId=${divisionId}` : ''}`),
  pay: (clubId: string, chargeId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/fee-charges/${chargeId}/payments`, { method: 'POST', body: JSON.stringify(body) }),
  transactions: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/transactions`),
  createTransaction: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/transactions`, { method: 'POST', body: JSON.stringify(body) }),
  voidTransaction: (clubId: string, id: string, reason: string) => apiFetch(`/api/v1/clubs/${clubId}/finance/transactions/${id}/void`, { method: 'POST', body: JSON.stringify({ reason }) }),
  exceptions: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/exceptions`),
  createException: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/exceptions`, { method: 'POST', body: JSON.stringify(body) }),
  salaryContracts: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/salary-contracts`),
  salaryPayables: (clubId: string, contractId?: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/salary-payables${contractId ? `?contractId=${contractId}` : ''}`),
  paySalaryContract: (clubId: string, cid: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/salary-contracts/${cid}/pay`, { method: 'POST', body: JSON.stringify(body) }),
  generateSalary: (clubId: string, period: string) => apiFetch<any>(`/api/v1/clubs/${clubId}/finance/salary-payables/generate`, { method: 'POST', body: JSON.stringify({ period }) }),
  createSalaryContract: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/salary-contracts`, { method: 'POST', body: JSON.stringify(body) }),
  updateSalaryContract: (clubId: string, cid: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/salary-contracts/${cid}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteSalaryContract: (clubId: string, cid: string) => apiFetch(`/api/v1/clubs/${clubId}/finance/salary-contracts/${cid}`, { method: 'DELETE' }),
  salaryRoster: (clubId: string, divisionId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/salary-roster?divisionId=${divisionId}`),
  duesSummary: (clubId: string, period: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/dues/summary?period=${period}`),
  dues: (clubId: string, divisionId: string, period?: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/dues?divisionId=${divisionId}${period ? `&period=${period}` : ''}`),
  payDues: (clubId: string, athleteId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/dues/${athleteId}/pay`, { method: 'POST', body: JSON.stringify(body) }),
  paySalary: (clubId: string, payableId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/salary-payables/${payableId}/payments`, { method: 'POST', body: JSON.stringify(body) }),
  sponsorships: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/sponsorships`),
  createSponsorship: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/sponsorships`, { method: 'POST', body: JSON.stringify(body) }),
  transfers: (clubId: string) => apiFetch<any[]>(`/api/v1/clubs/${clubId}/finance/transfers`),
  createTransfer: (clubId: string, body: any) => apiFetch(`/api/v1/clubs/${clubId}/finance/transfers`, { method: 'POST', body: JSON.stringify(body) }),
};