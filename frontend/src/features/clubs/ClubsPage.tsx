import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Pencil } from 'lucide-react';
import { clubsApi, disciplinesApi } from '@/api/endpoints/clubs';
import { uploadFile } from '@/api/endpoints/files';
import { useMeContext } from '@/hooks/usePermissions';
import { useCtxStore } from '@/stores/context.store';

const MODULE_LABELS: Record<string, string> = { attendance: 'Asistencia', finance: 'Finanzas', history: 'Históricos' };
const MODULES = ['attendance', 'finance', 'history'];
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
  const [editId, setEditId] = useState<string | null>(null);
  const tenantId = ctx.tenantId ?? me.data?.tenants[0]?.id ?? null;

  const clubsQ = useQuery({ queryKey: ['clubs', tenantId], queryFn: () => clubsApi.list(tenantId!), enabled: !!tenantId });
  const discQ = useQuery({ queryKey: ['disciplines'], queryFn: () => disciplinesApi.list() });
  const create = useMutation({
    mutationFn: async (body: any) => {
      let s = body.slug; let i = 2;
      for (;;) { try { return await clubsApi.create(tenantId!, { ...body, slug: s }); } catch (e: any) { if (e?.data?.error?.code === 'SLUG_TAKEN') s = `${body.slug}-${i++}`; else throw e; } }
    },
    onSuccess: () => { setName(''); setSlug(''); setSlugTouched(false); qc.invalidateQueries({ queryKey: ['clubs', tenantId] }); },
  });
  const toggleMod = useMutation({
    mutationFn: ({ clubId, code, enable }: any) => enable ? clubsApi.enableModule(clubId, code) : clubsApi.disableModule(clubId, code),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['clubs', tenantId] }); },
  });

  const quota = clubsQ.data?.quota;
  const full = !!quota && quota.used >= quota.limit;
  const club = clubsQ.data?.data.find((c) => c.id === editId);

  return (
    <div>
      <PageHeader title="Clubes" description="Gestiona clubes, módulos, identidad y cupo" />
      {!tenantId && <EmptyState title="Sin tenant" description="Crea un tenant" />}
      {tenantId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-3">
            {clubsQ.isLoading && <div className="text-muted">Cargando...</div>}
            {clubsQ.error && <ErrorState message={(clubsQ.error as any)?.message} onRetry={() => clubsQ.refetch()} />}
            {clubsQ.data?.data.length === 0 && <EmptyState title="Sin clubes" description="Crea el primero." />}
            {clubsQ.data?.data.map((c) => (
              <Card key={c.id}><CardContent className="p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-6 w-6 rounded-full shrink-0" style={{ background: c.primaryColor ?? '#059669' }} />
                  <div className="min-w-0"><div className="font-semibold truncate">{c.name} <span className="text-muted font-normal">/{c.slug}</span></div>
                    <div className="text-xs text-muted truncate">{c.status} · {c.modules?.length ? c.modules.map((m: string) => MODULE_LABELS[m] ?? m).join(', ') : 'sin módulos'}</div></div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge>{c.status === 'active' ? 'Activo' : 'Archivado'}</Badge>
                  <button className="text-primary hover:opacity-80" aria-label="Editar" onClick={() => setEditId(c.id)}><Pencil className="h-5 w-5" /></button>
                </div>
              </CardContent></Card>
            ))}
            {quota && <div className="text-sm text-muted">Clubes {quota.used}/{quota.limit}</div>}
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
              <Button className="w-full" disabled={full || create.isPending || !name || !slug || !discId}
                onClick={() => create.mutate({ name, slug, disciplineId: discId })}>
                {full ? 'Cupo lleno' : create.isPending ? 'Creando...' : 'Crear club'}
              </Button>
              {full && <div className="text-xs text-muted">Has alcanzado el límite de clubes de la licencia.</div>}
            </CardContent></Card>
          </div>
        </div>
      )}

      <Dialog open={!!editId} onOpenChange={(o) => { if (!o) setEditId(null); }}>
        <DialogContent>
          <DialogHeader title="Editar club" />
          {club && <EditClubForm club={club} onSaved={() => { setEditId(null); qc.invalidateQueries({ queryKey: ['clubs', tenantId] }); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EditClubForm({ club, onSaved }: { club: any; onSaved: () => void }) {
  const [name, setName] = useState(club.name);
  const [shortName, setShortName] = useState(club.shortName ?? '');
  const [city, setCity] = useState(club.city ?? '');
  const [primary, setPrimary] = useState(club.primaryColor ?? '#059669');
  const [secondary, setSecondary] = useState(club.secondaryColor ?? '#0F172A');
  const [logoFileId, setLogoFileId] = useState<string | null>(club.logoFileId ?? null);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => clubsApi.update(club.id, { name, shortName: shortName || null, city: city || null, primaryColor: primary, secondaryColor: secondary, logoFileId }),
    onSuccess: onSaved,
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });
  const toggleMod = useMutation({
    mutationFn: ({ code, enable }: any) => enable ? clubsApi.enableModule(club.id, code) : clubsApi.disableModule(club.id, code),
    onSuccess: () => { setError(null); },
  });
  async function onLogo(e: any) {
    const f = e.target.files?.[0]; if (!f) return;
    try { const id = await uploadFile(f, { purpose: 'club_logo', clubId: club.id }); setLogoFileId(id); }
    catch (err: any) { setError(err?.message ?? 'Error subiendo logo'); }
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Nombre</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1"><Label>Nombre corto</Label><Input value={shortName} onChange={(e) => setShortName(e.target.value)} /></div>
      <div className="space-y-1"><Label>Ciudad</Label><Input value={city} onChange={(e) => setCity(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><Label>Color primario</Label><input type="color" className="h-11 w-full rounded-sm border border-border" value={primary} onChange={(e) => setPrimary(e.target.value)} /></div>
        <div className="space-y-1"><Label>Color secundario</Label><input type="color" className="h-11 w-full rounded-sm border border-border" value={secondary} onChange={(e) => setSecondary(e.target.value)} /></div>
      </div>
      <div className="space-y-1"><Label>Logo</Label><input type="file" accept="image/*" className="text-sm" onChange={onLogo} /></div>
      <div className="space-y-2">
        <Label>Módulos</Label>
        {MODULES.map((m) => {
          const enabled = club.modules?.includes(m);
          return <div key={m} className="flex items-center justify-between"><span className="text-sm">{MODULE_LABELS[m]}</span>
            <Button size="sm" variant={enabled ? 'danger' : 'default'} onClick={() => toggleMod.mutate({ code: m, enable: !enabled })}>{enabled ? 'Desactivar' : 'Activar'}</Button></div>;
        })}
      </div>
      {error && <div className="text-sm text-danger">{error}</div>}
      <div className="flex flex-col sm:flex-row gap-2">
        <Button className="flex-1" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Guardando...' : 'Guardar'}</Button>
      </div>
    </div>
  );
}