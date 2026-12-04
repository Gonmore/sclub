import { useEffect } from 'react';
import { useMeContext } from '@/hooks/usePermissions';
import { useCtxStore } from '@/stores/context.store';

export function ContextBar() {
  const q = useMeContext();
  const ctx = useCtxStore();
  const tenants = q.data?.tenants ?? [];
  const tenant = tenants.find((t) => t.id === ctx.tenantId) ?? tenants[0];
  const clubs = tenant?.clubs ?? [];
  const club = clubs.find((c) => c.id === ctx.clubId) ?? clubs[0];
  const divisions = club?.divisions ?? [];

  useEffect(() => {
    if (q.isLoading || !tenants.length) return;
    const patch: Partial<{ tenantId: string | null; clubId: string | null }> = {};
    if (!ctx.tenantId && tenant) patch.tenantId = tenant.id;
    if (!ctx.clubId && club) patch.clubId = club.id;
    if (Object.keys(patch).length) ctx.set(patch);
  }, [q.isLoading, tenants.length, ctx.tenantId, ctx.clubId, tenant?.id, club?.id]);

  if (q.isLoading) return <div className="text-sm text-muted">Cargando contexto...</div>;
  if (!tenants.length) return <div className="text-sm text-muted">Vista plataforma · sin memberships de tenant</div>;

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <select
        className="h-9 rounded-sm border border-border bg-white px-2"
        value={tenant?.id ?? ''}
        onChange={(e) => {
          const t = tenants.find((x) => x.id === e.target.value)!;
          ctx.set({ tenantId: t.id, clubId: t.clubs[0]?.id ?? null, divisionId: null });
        }}
      >
        {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <span className="text-muted">›</span>
      <select
        className="h-9 rounded-sm border border-border bg-white px-2"
        value={club?.id ?? ''}
        onChange={(e) => ctx.set({ clubId: e.target.value, divisionId: null })}
      >
        {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}{c.modules.length ? ` · ${c.modules.join(', ')}` : ''}</option>)}
      </select>
      <span className="text-muted">›</span>
      <select
        className="h-9 rounded-sm border border-border bg-white px-2"
        value={club?.divisions.find((d) => d.id === ctx.divisionId)?.id ?? ''}
        onChange={(e) => ctx.set({ divisionId: e.target.value || null })}
      >
        <option value="">Todas las divisiones</option>
        {divisions.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.branch})</option>)}
      </select>
    </div>
  );
}