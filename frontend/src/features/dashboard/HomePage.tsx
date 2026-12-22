import { Card, CardContent } from '@/components/ui/card';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth.store';
import { platformApi, type Tenant } from '@/api/endpoints/platform';

export function HomePage() {
  const user = useAuthStore((s) => s.user);
  const isPlatform = !!user?.isPlatformAdmin;
  const q = useQuery({ queryKey: ['platform-tenants-home'], queryFn: () => platformApi.listTenants({ page: 1, pageSize: 50 }), enabled: isPlatform });

  if (isPlatform) {
    const tenants = q.data?.data ?? [];
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-secondary">Inicio · Plataforma</h1>
          <p className="text-sm text-muted">Resumen de tenants y suscripción.</p>
        </div>
        {q.isLoading && <div className="text-sm text-muted">Cargando tenants...</div>}
        {q.error && <div className="text-sm text-danger">{(q.error as any)?.message ?? 'Error'}</div>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tenants.map((t: Tenant) => (
            <Card key={t.id}><CardContent className="p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{t.name}</div>
                  <div className="text-sm text-muted">/{t.slug}</div>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${t.status === 'active' ? 'bg-success text-white' : 'bg-slate-200 text-slate-700'}`}>{t.status}</span>
              </div>
              <div className="text-sm text-muted">Clubes {t.usage?.clubsUsed ?? 0}/{t.maxClubs} · Módulos máx. {t.maxModulesPerClub}</div>
              <div className="text-xs text-muted">
                {t.createdAt ? `Creado ${new Date(t.createdAt).toLocaleDateString()}` : 'Sin fecha'}{t.currency ? ` · ${t.currency}` : ''}{t.timezone ? ` · ${t.timezone}` : ''}
              </div>
            </CardContent></Card>
          ))}
          {tenants.length === 0 && !q.isLoading && <Card><CardContent className="p-5 text-sm text-muted">Sin tenants.</CardContent></Card>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-display font-semibold text-secondary">Inicio</h1>
        <p className="text-sm text-muted">Bienvenido, {user?.fullName || 'usuario'}.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card><CardContent className="p-5"><div className="text-sm text-muted">Estado</div><div className="text-2xl font-display mt-1">Operación</div><div className="text-sm text-muted mt-2">Fases 1–7 completas.</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-sm text-muted">Rol</div><div className="text-2xl font-display mt-1">{user?.isPlatformAdmin ? 'Platform Admin' : 'Usuario'}</div></CardContent></Card>
      </div>
    </div>
  );
}