import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { platformApi, type Tenant } from '@/api/endpoints/platform';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { useCtxStore } from '@/stores/context.store';
import { validateFields, type FieldErrors } from '@/lib/form';

const MODULES = [
  { value: 'attendance', label: 'Asistencia' },
  { value: 'finance', label: 'Finanzas' },
  { value: 'history', label: 'Salud y Progreso' },
] as const;

function errorMessage(error: any) {
  return error?.data?.error?.message ?? error?.message ?? 'Error';
}

export function TenantsPage() {
  const qc = useQueryClient();
  const setCtx = useCtxStore((s) => s.set);
  const q = useQuery({ queryKey: ['platform-tenants'], queryFn: () => platformApi.listTenants({ page: 1, pageSize: 20 }) });
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [maxClubs, setMaxClubs] = useState('3');
  const [clubLimits, setClubLimits] = useState<string[]>(['1', '1', '1']);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPass, setOwnerPass] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [managementId, setManagementId] = useState<string | null>(null);
  const [extendDays, setExtendDays] = useState('30');
  const [modules, setModules] = useState<Record<string, string[]>>({});
  const [createErrors, setCreateErrors] = useState<FieldErrors>({});

  const management = useQuery({
    queryKey: ['platform-tenant', managementId],
    queryFn: () => platformApi.getTenant(managementId!),
    enabled: !!managementId,
  });

  useEffect(() => {
    if (!management.data) return;
    setModules(Object.fromEntries((management.data.usage?.clubs ?? []).map((c) => [c.id, c.modules ?? []])));
  }, [management.data?.tenant.id]);

  const create = useMutation({
    mutationFn: () => {
      const limits = clubLimits.map((v) => Math.max(0, Math.min(3, Number(v) || 0)));
      return platformApi.createTenant({ name, slug, maxClubs: Number(maxClubs), maxModulesPerClub: Math.max(0, ...limits), clubModuleLimits: limits.map((maxModules) => ({ maxModules })), owner: { email: ownerEmail, fullName: ownerName, password: ownerPass } });
    },
    onSuccess: () => {
      setName(''); setSlug(''); setOwnerEmail(''); setOwnerName(''); setOwnerPass(''); setClubLimits(['1', '1', '1']);
      setCreateOpen(false); qc.invalidateQueries({ queryKey: ['platform-tenants'] });
    },
  });

  const extend = useMutation({
    mutationFn: () => platformApi.extendLicense(managementId!, Number(extendDays)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['platform-tenants'] });
      qc.invalidateQueries({ queryKey: ['platform-tenant', managementId] });
    },
  });

  const changeStatus = useMutation({
    mutationFn: ({ tenantId, status }: { tenantId: string; status: string }) => platformApi.patchTenant(tenantId, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['platform-tenants'] });
      qc.invalidateQueries({ queryKey: ['platform-tenant', managementId] });
    },
  });

  const saveModules = useMutation({
    mutationFn: ({ tenantId, clubId, mods }: { tenantId: string; clubId: string; mods: string[] }) => platformApi.setClubModules(tenantId, clubId, mods),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['platform-tenants'] });
      qc.invalidateQueries({ queryKey: ['platform-tenant', managementId] });
    },
  });

  const openManage = (t: Tenant) => {
    setModules(Object.fromEntries((t.usage?.clubs ?? []).map((c) => [c.id, c.modules ?? []])));
    setManagementId(t.id);
  };

  return (
    <div>
      <PageHeader title="Tenants" description="Crea y administra los clubes de la plataforma" action={<Button onClick={() => { setName(''); setSlug(''); setOwnerEmail(''); setOwnerName(''); setOwnerPass(''); setClubLimits(['1', '1', '1']); setCreateOpen(true); }}>Crear nuevo tenant</Button>} />
      <div className="space-y-3">
        {q.isLoading && <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>}
        {q.error && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
        {q.data && q.data.data.length === 0 && <EmptyState title="Sin tenants" description="Crea el primero con el botÃ³n Crear nuevo tenant." />}
        {q.data?.data.map((t: Tenant) => (
          <Card key={t.id}><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold">{t.name} <span className="text-muted font-normal">/{t.slug}</span></div>
              <div className="text-sm text-muted">{t.status} Â· Clubes {t.usage?.clubsUsed ?? 0}/{t.maxClubs} Â· MÃ³dulos mÃ¡x. {t.maxModulesPerClub}</div>
              <div className="text-xs text-muted">Licencia: {t.licenseExpiresAt ? new Date(t.licenseExpiresAt).toLocaleString() : 'Sin vencimiento'} Â· {t.currency} Â· {t.timezone}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => openManage(t)}>Gestionar</Button>
              {t.status !== 'active'
                ? <Button size="sm" onClick={() => changeStatus.mutate({ tenantId: t.id, status: 'active' })}>Activar</Button>
                : <Button size="sm" variant="outline" onClick={() => changeStatus.mutate({ tenantId: t.id, status: 'suspended' })}>Desactivar</Button>}
            </div>
          </CardContent></Card>
        ))}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader title="Crear nuevo tenant" />
          <div className="space-y-3">
            <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Slug</Label><Input value={slug} onChange={(e) => setSlug(e.target.value)} /></div>
            <div className="space-y-1"><Label>MÃ¡x. clubes</Label><Input type="number" min={1} max={20} value={maxClubs} onChange={(e) => { const n = Math.max(1, Math.min(20, Number(e.target.value) || 1)); setMaxClubs(String(n)); setClubLimits((prev) => Array.from({ length: n }, (_, i) => prev[i] ?? '0')); }} /></div>
            <div className="space-y-1">
              <Label>MÃ³dulos por club</Label>
              <div className="grid grid-cols-2 gap-2">
                {Array.from({ length: Math.max(0, Number(maxClubs) || 0) }, (_, i) => (
                  <div key={i} className="space-y-1">
                    <div className="text-[11px] text-muted">Club {i + 1}</div>
                    <Input type="number" min={0} max={3} value={clubLimits[i] ?? '0'} onChange={(e) => setClubLimits((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))} />
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-muted">0 = sin mÃ³dulos, 1â€“3 = lÃ­mite de mÃ³dulos habilitables en ese club.</div>
            </div>
            <div className="space-y-1"><Label>Owner email</Label><Input value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} /></div>
            <div className="space-y-1"><Label>Owner nombre</Label><Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Owner contraseÃ±a</Label><Input type="password" value={ownerPass} onChange={(e) => setOwnerPass(e.target.value)} /></div>
            {create.error && <div className="text-sm text-danger">{errorMessage(create.error)}</div>}
            <div className="flex gap-2">
              <Button className="flex-1" disabled={create.isPending || !name || !slug || !ownerEmail || !ownerName || !ownerPass} onClick={() => create.mutate()}>
                {create.isPending ? 'Creando...' : 'Crear tenant'}
              </Button>
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!managementId} onOpenChange={(open) => { if (!open) setManagementId(null); }}>
        <DialogContent>
          <DialogHeader title="Gestionar tenant" />
          {management.isLoading && <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></div>}
          {management.error && <ErrorState message={errorMessage(management.error)} onRetry={() => management.refetch()} />}
          {management.data && (
            <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
              <div className="rounded-lg border p-3 text-sm">
                <div className="font-semibold">{management.data.tenant.name} <span className="text-muted">/{management.data.tenant.slug}</span></div>
                <div className="text-muted">Estado: {management.data.tenant.status} Â· Licencia: {management.data.tenant.licenseExpiresAt ? new Date(management.data.tenant.licenseExpiresAt).toLocaleString() : 'Sin vencimiento'}</div>
                <div className="text-muted">Cluyes {management.data.usage?.clubsUsed ?? 0}/{management.data.tenant.maxClubs} Â· MÃ³dulos mÃ¡x. por club {management.data.tenant.maxModulesPerClub}</div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold">Extender licencia</div>
                <div className="flex gap-2">
                  <Input type="number" min={1} max={3650} value={extendDays} onChange={(e) => setExtendDays(e.target.value)} className="w-28" />
                  <Button disabled={extend.isPending || !Number(extendDays)} onClick={() => extend.mutate()}>{extend.isPending ? 'Extendendo...' : 'Extender por dÃ­as'}</Button>
                </div>
                {extend.error && <div className="text-sm text-danger">{errorMessage(extend.error)}</div>}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button disabled={changeStatus.isPending || management.data.tenant.status === 'active'} onClick={() => changeStatus.mutate({ tenantId: management.data.tenant.id, status: 'active' })}>Activar</Button>
                <Button variant="outline" disabled={changeStatus.isPending || management.data.tenant.status === 'suspended'} onClick={() => changeStatus.mutate({ tenantId: management.data.tenant.id, status: 'suspended' })}>Desactivar</Button>
              </div>
              {changeStatus.error && <div className="text-sm text-danger">{errorMessage(changeStatus.error)}</div>}

              <div className="space-y-3">
                <div className="font-semibold">Clubes y mÃ³dulos</div>
                {(management.data.usage?.clubs ?? []).length === 0 && <div className="text-sm text-muted">Este tenant no tiene clubes creados.</div>}
                {(management.data.usage?.clubs ?? []).map((c) => {
                  const selected = modules[c.id] ?? [];
                  const dirty = JSON.stringify(selected.sort()) !== JSON.stringify((c.modules ?? []).slice().sort());
                  return (
                    <div key={c.id} className="rounded-lg border p-3 space-y-2">
                      <div className="font-medium">{c.name} <span className="text-xs text-muted">/{c.slug} Â· {c.status}</span></div>
                      <div className="flex flex-wrap gap-3">
                        {MODULES.map((m) => (
                          <label key={m.value} className="flex items-center gap-1.5 text-sm">
                            <input type="checkbox" checked={selected.includes(m.value)} onChange={(e) => setModules((prev) => ({ ...prev, [c.id]: e.target.checked ? [...prev[c.id], m.value] : prev[c.id].filter((x) => x !== m.value) }))} />
                            {m.label}
                          </label>
                        ))}
                      </div>
                      <Button size="sm" disabled={saveModules.isPending || !dirty} onClick={() => saveModules.mutate({ tenantId: management.data.tenant.id, clubId: c.id, mods: selected })}>
                        {saveModules.isPending ? 'Guardando...' : 'Guardar mÃ³dulos'}
                      </Button>
                      {saveModules.error && <div className="text-xs text-danger">{errorMessage(saveModules.error)}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
