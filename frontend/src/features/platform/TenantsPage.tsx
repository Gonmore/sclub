import { useQuery } from '@tanstack/react-query';
import { platformApi, type Tenant } from '@/api/endpoints/platform';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export function TenantsPage() {
  const q = useQuery({ queryKey: ['platform-tenants'], queryFn: () => platformApi.listTenants({ page: 1, pageSize: 20 }) });
  return (
    <div>
      <PageHeader title="Tenants" description="Gestión de clientes de la plataforma" />
      {q.isLoading && <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-20 w-full" />)}</div>}
      {q.error && <ErrorState message={(q.error as any)?.message || 'Error'} onRetry={() => q.refetch()} />}
      {q.data && q.data.data.length === 0 && <EmptyState title="Sin tenants" description="Crea el primer tenant desde la API o seed." />}
      {q.data && q.data.data.length > 0 && (
        <div className="grid gap-3">
          {q.data.data.map((t: Tenant) => (
            <Card key={t.id}><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="font-semibold">{t.name} <span className="text-muted font-normal">/{t.slug}</span></div>
                <div className="text-sm text-muted">{t.status} · Clubes {t.usage?.clubsUsed ?? 0}/{t.maxClubs} · Módulos máx. {t.maxModulesPerClub}</div>
              </div>
              <div className="text-xs text-muted">{t.currency} · {t.timezone}</div>
            </CardContent></Card>
          ))}
        </div>
      )}
    </div>
  );
}
