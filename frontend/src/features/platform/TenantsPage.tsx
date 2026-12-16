import { useState } from 'react';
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
  const create = useMutation({
    mutationFn: () => { const limits = clubLimits.map((v) => Math.max(0, Math.min(3, Number(v) || 0))); return platformApi.createTenant({ name, slug, maxClubs: Number(maxClubs), maxModulesPerClub: Math.max(0, ...limits), clubModuleLimits: limits.map((maxModules) => ({ maxModules })), owner: { email: ownerEmail, fullName: ownerName, password: ownerPass } }); },
    onSuccess: () => { setName(''); setSlug(''); setOwnerEmail(''); setOwnerName(''); setOwnerPass(''); setClubLimits(['1', '1', '1']); setCreateOpen(false); qc.invalidateQueries({ queryKey: ['platform-tenants'] }); },
  });

  return (
    <div>
      <PageHeader title="Tenants" description="Crea y administra los clubes de la plataforma" action={<Button onClick={() => { setName(''); setSlug(''); setOwnerEmail(''); setOwnerName(''); setOwnerPass(''); setClubLimits(['1', '1', '1']); setCreateOpen(true); }}>Crear nuevo tenant</Button>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {q.isLoading && <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>}
          {q.error && <ErrorState message={(q.error as any)?.message} onRetry={() => q.refetch()} />}
          {q.data && q.data.data.length === 0 && <EmptyState title="Sin tenants" description="Crea el primero con el formulario." />}
          {q.data?.data.map((t: Tenant) => (
            <Card key={t.id}><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="font-semibold">{t.name} <span className="text-muted font-normal">/{t.slug}</span></div>
                <div className="text-sm text-muted">{t.status} · Clubes {t.usage?.clubsUsed ?? 0}/{t.maxClubs} · Módulos máx. {t.maxModulesPerClub}</div>
              </div>
              <div className="flex items-center gap-2">
                <div className="text-xs text-muted">{t.currency} · {t.timezone}</div>
                <Button size="sm" variant="outline" onClick={() => { setCtx({ tenantId: t.id, clubId: null }); window.location.href = '/clubs'; }}>Gestionar</Button>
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
              <div className="space-y-1"><Label>Máx. clubes</Label><Input type="number" min={1} max={20} value={maxClubs} onChange={(e) => { const n = Math.max(1, Math.min(20, Number(e.target.value) || 1)); setMaxClubs(String(n)); setClubLimits((prev) => Array.from({ length: n }, (_, i) => prev[i] ?? '0')); }} /></div>
              <div className="space-y-1">
                <Label>Módulos por club</Label>
                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: Math.max(0, Number(maxClubs) || 0) }, (_, i) => (
                    <div key={i} className="space-y-1">
                      <div className="text-[11px] text-muted">Club {i + 1}</div>
                      <Input type="number" min={0} max={3} value={clubLimits[i] ?? '0'} onChange={(e) => setClubLimits((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))} />
                    </div>
                  ))}
                </div>
                <div className="text-[11px] text-muted">0 = sin módulos, 1–3 = límite de módulos habilitables en ese club.</div>
              </div>
              <div className="space-y-1"><Label>Owner email</Label><Input value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} /></div>
              <div className="space-y-1"><Label>Owner nombre</Label><Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} /></div>
              <div className="space-y-1"><Label>Owner contraseña</Label><Input type="password" value={ownerPass} onChange={(e) => setOwnerPass(e.target.value)} /></div>
              {create.error && <div className="text-sm text-danger">{(create.error as any)?.data?.error?.message ?? 'Error'}</div>}
              <div className="flex gap-2">
                <Button className="flex-1" disabled={create.isPending || !name || !slug || !ownerEmail || !ownerName || !ownerPass} onClick={() => create.mutate()}>
                  {create.isPending ? 'Creando...' : 'Crear tenant'}
                </Button>
                <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancelar</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
