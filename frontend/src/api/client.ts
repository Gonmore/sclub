import { env } from '@/config/env';
import { useAuthStore } from '@/stores/auth.store';

export type ApiError = { error: { code: string; message: string; details?: any; requestId?: string } };

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const res = await fetch(`${env.VITE_API_BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return null;
      const data = await res.json();
      useAuthStore.getState().setAccessToken(data.accessToken);
      return data.accessToken as string;
    })().finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

function formatValidationMessage(data: any): string | null {
  const err = data?.error;
  if (err?.code !== 'VALIDATION_ERROR') return null;
  const issues = err?.details?.issues;
  if (!Array.isArray(issues) || issues.length === 0) return 'Solicitud inválida';
  const labels: Record<string, string> = {
    name: 'Nombre', slug: 'Slug', shortName: 'Nombre corto', city: 'Ciudad', disciplineId: 'Disciplina',
    primaryColor: 'Color principal', secondaryColor: 'Color secundario', logoFileId: 'Logo',
    email: 'Email', password: 'Contraseña', fullName: 'Nombre completo', firstName: 'Nombre', lastName: 'Apellido',
    phone: 'Teléfono', documentType: 'Tipo de documento', documentNumber: 'Documento', birthDate: 'Fecha de nacimiento',
    sex: 'Sexo', divisionId: 'División', clubId: 'Club', tenantId: 'Tenant', role: 'Rol',
    amount: 'Monto', period: 'Periodo', description: 'Descripción', occurredOn: 'Fecha', dueDate: 'Fecha de vencimiento',
    validFrom: 'Vigente desde', validTo: 'Vigente hasta', startsOn: 'Fecha inicio', endsOn: 'Fecha fin',
    scheduledStart: 'Inicio', scheduledEnd: 'Fin', title: 'Título', eventType: 'Tipo', status: 'Estado',
    categoryId: 'Categoría', kind: 'Tipo', quantity: 'Cantidad', sku: 'SKU', unitCost: 'Costo unitario',
    reason: 'Motivo', notes: 'Notas', maxClubs: 'Máximo de clubes', maxModulesPerClub: 'Máximo de módulos',
    currency: 'Moneda', timezone: 'Zona horaria', locale: 'Idioma', contactEmail: 'Email de contacto',
  };
  const parts = issues.map((i: any) => {
    const path = Array.isArray(i?.path) ? i.path.filter((p: any) => typeof p === 'string' || typeof p === 'number').join('.') : '';
    const label = labels[path] || path || 'Campo';
    const msg = typeof i?.message === 'string' ? i.message : 'inválido';
    return `${label}: ${msg}`;
  });
  return parts.join('. ');
}

export async function apiFetch<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const token = useAuthStore.getState().accessToken;
  const headers = new Headers(init.headers);
  const hasAuth = headers.has('Authorization');
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json');
  if (token && !hasAuth) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${env.VITE_API_BASE_URL}${path}`, { ...init, headers, credentials: 'include' });
  if (res.status === 401 && retry && !hasAuth) {
    const next = await refreshAccessToken();
    if (next) return apiFetch<T>(path, init, false);
    useAuthStore.getState().clear();
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const message = formatValidationMessage(data) || data?.error?.message || 'Error en la solicitud';
    const err = new Error(message) as Error & { status?: number; data?: any };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}
