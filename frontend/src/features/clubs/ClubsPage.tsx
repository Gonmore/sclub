import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { clubsApi, disciplinesApi } from '@/api/endpoints/clubs';
import { useMeContext } from '@/hooks/usePermissions';
import { useCtxStore } from '@/stores/context.store';

const MODULE_LABELS: Record<string, string> = { attendance: 'Asistencia', finance: 'Finanzas', history: 'Históricos' };
function slugify(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function ClubsPage() {
  const qc = useQueryClient();
  const ctx = useCtxStore();
  const me = useMeContext();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [discId, setDiscId] = useState('');
  const tenantId = ctx.tenantId ?? me.data?.tenants[0]?.id ?? null;

  useEffect(() => { if (tenantId && !ctx.tenantId) ctx.set({ tenantId }); }, [tenantId]);

  const clubsQ = useQuery({ queryKey: ['clubs', tenantId], queryFn: () => clubsApi.list(tenantId!), enabled: !!tenantId });
  const discQ = useQuery({ queryKey: ['disciplines'], queryFn: () => disciplinesApi.list() });
  const create = useMutation({
    mutationFn: async (body: any) => {
      let s = body.slug; let i = 2;
      for (;;) {
        try { return await clubsApi.create(tenantId!, { ...body, slug: s }); }
        catch (e: any) { if (e?.data?.error?.code === 'SLUG_TAKEN') s = `${body.slug}-${i++}`; else throw e; }
      }
    },
    onSuccess: () => { setName(''); setSlug(''); setSlugTouched(false); qc.invalidateQueries({ queryKey: ['clubs', tenantId] }); },
  });
  const toggleMod = useMutation({
    mutationFn: ({ clubId, code, enable }: any) => enable ? clubsApi.enableModule(clubId, code) : clubsApi.disableModule(clubId, code),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clubs', tenantId] }),
  });

  const club = clubsQ.data?.data.find((c) => c.id === ctx.clubId) ?? clubsQ.data?.data[0];
  const modsQ = useQuery({ queryKey: ['club-modules', club?.id], queryFn: () => clubsApi.modules(club!.id), enabled: !!club });

  return (
    <div>
      <PageHeader title="Clubes" description="Gestiona los clubes del tenant y sus módulos" />
      {!tenantId && <EmptyState title="Sin tenant" description="Crea un tenant desde Platform Admin." />}
      {tenantId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="space-y-3">
            {clubsQ.isLoading && <div className="text-muted">Cargando...</div>}
            {clubsQ.error && <ErrorState message={(clubsQ.error as any)?.message} onRetry={() => clubsQ.refetch()} />}
            {clubsQ.data?.data.length === 0 && <EmptyState title="Sin clubes" description="Crea el primer club." />}
            {clubsQ.data?.data.map((c) => (
              <Card key={c.id} className={club?.id === c.id ? 'ring-2 ring-primary' : ''}>
                <CardContent className="p-4 flex items-center justify-between gap-3 cursor-pointer" onClick={() => ctx.set({ clubId: c.id, divisionId: null })}>
                  <div>
                    <div className="font-semibold">{c.name} <span className="text-muted font-normal">/{c.slug}</span></div>
                    <div className="text-sm text-muted">{c.status}{c.city ? ` · ${c.city}` : ''}</div>
                  </div>
                  <Badge>{c.status === 'active' ? 'Activo' : 'Archivado'}</Badge>
                </CardContent>
              </Card>
            ))}
            {clubsQ.data && (
              <div className="text-sm text-muted">Clubes {clubsQ.data.quota.used}/{clubsQ.data.quota.limit}</div>
            )}
          </div>

          <div className="space-y-4">
            <Card><CardContent className="p-4 space-y-3">
              <h3 className="font-semibold">Nuevo club</h3>
              <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} /></div>
              <div className="space-y-1"><Label>Slug</Label><Input value={slug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }} /></div>
              <div className="space-y-1"><Label>Disciplina</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={discId} onChange={(e) => setDiscId(e.target.value)}>
                  <option value="">Seleccionar...</option>
                  {(discQ.data ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message ?? 'Error'}</div>}
              <Button className="w-full" disabled={create.isPending || !name || !slug || !discId}
                onClick={() => create.mutate({ name, slug, disciplineId: discId })}>
                {create.isPending ? 'Creando...' : 'Crear club'}
              </Button>
            </CardContent></Card>

            {club && (
              <Card><CardContent className="p-4 space-y-3">
                <h3 className="font-semibold">Módulos · {club.name}</h3>
                {modsQ.data?.modules.map((m) => (
                  <div key={m.code} className="flex items-center justify-between">
                    <span>{MODULE_LABELS[m.code] ?? m.code}</span>
                    <Button size="sm" variant={m.enabled ? 'danger' : 'default'}
                      onClick={() => toggleMod.mutate({ clubId: club.id, code: m.code, enable: !m.enabled })}>
                      {m.enabled ? 'Desactivar' : 'Activar'}
                    </Button>
                  </div>
                ))}
                {modsQ.data && <div className="text-sm text-muted">Módulos {modsQ.data.quota.used}/{modsQ.data.quota.limit}</div>}
                {(modsQ.data?.modules ?? []).length === 0 && <div className="text-sm text-muted">Activa el primer módulo.</div>}
              </CardContent></Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}