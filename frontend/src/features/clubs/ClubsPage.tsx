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
import { PhotoObjectivesPanel } from '@/components/common/PhotoObjectivesPanel';
import { validateFields, type FieldErrors } from '@/lib/form';

const MODULE_LABELS: Record<string, string> = { attendance: 'Asistencia', finance: 'Finanzas', history: 'Históricos' };
const MODULES = ['attendance', 'finance', 'history'];
function slugify(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function FieldError({ message }: { message?: string }) {
  return message ? <div className="text-xs text-danger mt-1">{message}</div> : null;
}

export function ClubsPage() {
  const qc = useQueryClient();
  const ctx = useCtxStore();
  const me = useMeContext();
  const [editId, setEditId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [objClubId, setObjClubId] = useState<string | null>(null);
  const tenantId = ctx.tenantId ?? me.data?.tenants[0]?.id ?? null;
  const tenant = me.data?.tenants.find((t) => t.id === tenantId);

  const clubsQ = useQuery({ queryKey: ['clubs', tenantId], queryFn: () => clubsApi.list(tenantId!), enabled: !!tenantId });
  const discQ = useQuery({ queryKey: ['disciplines'], queryFn: () => disciplinesApi.list() });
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
            {tenant && club && <Card><CardContent className="p-4 space-y-2">
              <h3 className="font-semibold">Registro de atletas</h3>
              <div className="text-xs text-muted break-all">{`${window.location.origin}/a/register?c=${tenant.slug}.${club.slug}`}</div>
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/a/register?c=${tenant.slug}.${club.slug}`)}>Copiar enlace</Button>
            </CardContent></Card>}
            <Card><CardContent className="p-4 space-y-2">
              <h3 className="font-semibold">Clubes de la licencia</h3>
              <div className="text-sm text-muted">{quota ? `${quota.used}/${quota.limit} clubes` : '...'}</div>
              <Button className="w-full" disabled={full} onClick={() => setCreateOpen(true)}>{full ? 'Cupo lleno' : 'Crear club'}</Button>
              {full && <div className="text-xs text-muted">Has alcanzado el límite de clubes.</div>}
            </CardContent></Card>
          </div>
        </div>
      )}
      <div className="mt-4 space-y-2">
          <div className="flex items-center gap-2">
            <Label>Club para objetivos</Label>
            <select className="h-9 rounded-sm border border-border bg-white px-2" value={objClubId ?? ''} onChange={(e) => setObjClubId(e.target.value || null)}>
              <option value="">Selecciona un club...</option>
              {clubsQ.data?.data.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {objClubId && <PhotoObjectivesPanel clubId={objClubId} clubSlug={clubsQ.data?.data.find((c: any) => c.id === objClubId)?.slug} title="Objetivos del club" />}
        </div>

      <Dialog open={!!editId} onOpenChange={(o) => { if (!o) setEditId(null); }}>
        <DialogContent>
          <DialogHeader title="Editar club" />
          {club && <EditClubForm club={club} onSaved={() => { setEditId(null); qc.invalidateQueries({ queryKey: ['clubs', tenantId] }); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader title="Crear club" />
          <CreateClubForm tenantId={tenantId!} disciplines={discQ.data ?? []} onSaved={() => { setCreateOpen(false); qc.invalidateQueries({ queryKey: ['clubs', tenantId] }); }} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ColorFields({ primary, setPrimary, secondary, setSecondary }: any) {
  return (
    <div className="grid grid-cols-2 gap-2">
<div className="space-y-1"><Label>Color oscuro</Label><input type="color" className="h-11 w-full rounded-sm border border-border" value={primary} onChange={(e) => setPrimary(e.target.value)} /></div>
        <div className="space-y-1"><Label>Color claro</Label><input type="color" className="h-11 w-full rounded-sm border border-border" value={secondary} onChange={(e) => setSecondary(e.target.value)} /></div>
    </div>
  );
}

function ModuleToggles({ modules, onToggle }: { modules: string[]; onToggle: (code: string, enable: boolean) => void }) {
  return (
    <div className="space-y-2">
      <Label>Módulos</Label>
      {MODULES.map((m) => {
        const enabled = modules.includes(m);
        return <div key={m} className="flex items-center justify-between"><span className="text-sm">{MODULE_LABELS[m]}</span>
          <Button size="sm" variant={enabled ? 'danger' : 'default'} onClick={() => onToggle(m, !enabled)}>{enabled ? 'Desactivar' : 'Activar'}</Button></div>;
      })}
    </div>
  );
}

function CreateClubForm({ tenantId, disciplines, onSaved }: { tenantId: string; disciplines: any[]; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [city, setCity] = useState('');
  const [primary, setPrimary] = useState('#059669');
  const [secondary, setSecondary] = useState('#0F172A');
  const [discId, setDiscId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [modules, setModules] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const create = useMutation({
    mutationFn: async () => {
      let s = slugify(name); let i = 2;
      let created: any;
      for (;;) {
        try { created = await clubsApi.create(tenantId, { name: name.trim(), slug: s, disciplineId: discId, shortName: shortName.trim() || null, city: city.trim() || null, primaryColor: primary, secondaryColor: secondary }); break; }
        catch (e: any) { if (e?.data?.error?.code === 'SLUG_TAKEN') s = `${slugify(name)}-${i++}`; else throw e; }
      }
      if (file) { const logoId = await uploadFile(file, { purpose: 'club_logo', clubId: created.id }); await clubsApi.update(created.id, { logoFileId: logoId }); }
      for (const m of modules) await clubsApi.enableModule(created.id, m);
      return created;
    },
    onSuccess: onSaved,
    onError: (e: any) => setError(e?.message ?? 'Error al crear club'),
  });
  function submit() {
    const errs = validateFields({ name: [[name, 'Nombre es requerido']], disciplineId: [[discId, 'Disciplina es requerida']] });
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    setError(null);
    create.mutate();
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Nombre *</Label><Input value={name} onChange={(e) => { setName(e.target.value); setFieldErrors((p) => ({ ...p, name: '' })); }} />{fieldErrors.name && <FieldError message={fieldErrors.name} />}</div>
      <div className="space-y-1"><Label>Nombre corto</Label><Input value={shortName} onChange={(e) => setShortName(e.target.value)} /></div>
      <div className="space-y-1"><Label>Ciudad</Label><Input value={city} onChange={(e) => setCity(e.target.value)} /></div>
      <div className="space-y-1"><Label>Disciplina *</Label>
        <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={discId} onChange={(e) => { setDiscId(e.target.value); setFieldErrors((p) => ({ ...p, disciplineId: '' })); }}>
          <option value="">Seleccionar...</option>
          {disciplines.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {fieldErrors.disciplineId && <FieldError message={fieldErrors.disciplineId} />}
      </div>
      <ColorFields primary={primary} setPrimary={setPrimary} secondary={secondary} setSecondary={setSecondary} />
      <div className="space-y-1"><Label>Logo</Label><input type="file" accept="image/*" className="text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      <ModuleToggles modules={modules} onToggle={(code, enable) => setModules((prev) => enable ? [...new Set([...prev, code])] : prev.filter((x) => x !== code))} />
      {error && <div className="text-sm text-danger">{error}</div>}
      <Button className="w-full" disabled={create.isPending} onClick={submit}>{create.isPending ? 'Creando...' : 'Crear club'}</Button>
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
  const [modules, setModules] = useState<string[]>(club.modules ?? []);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const save = useMutation({
    mutationFn: () => clubsApi.update(club.id, { name: name.trim(), shortName: shortName.trim() || null, city: city.trim() || null, primaryColor: primary, secondaryColor: secondary, logoFileId }),
    onSuccess: onSaved,
    onError: (e: any) => setError(e?.message ?? 'Error al guardar'),
  });
  const toggleMod = useMutation({
    mutationFn: ({ code, enable }: any) => enable ? clubsApi.enableModule(club.id, code) : clubsApi.disableModule(club.id, code),
    onSuccess: (_: any, vars: any) => setModules((prev) => vars.enable ? [...new Set([...prev, vars.code])] : prev.filter((x) => x !== vars.code)),
    onError: (e: any) => setError(e?.message ?? 'Error al cambiar módulo'),
  });
  async function onLogo(e: any) {
    const f = e.target.files?.[0]; if (!f) return;
    try { const id = await uploadFile(f, { purpose: 'club_logo', clubId: club.id }); setLogoFileId(id); }
    catch (err: any) { setError(err?.message ?? 'Error subiendo logo'); }
  }
  function submit() {
    const errs = validateFields({ name: [[name, 'Nombre es requerido']] });
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    setError(null);
    save.mutate();
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1"><Label>Nombre *</Label><Input value={name} onChange={(e) => { setName(e.target.value); setFieldErrors((p) => ({ ...p, name: '' })); }} />{fieldErrors.name && <FieldError message={fieldErrors.name} />}</div>
      <div className="space-y-1"><Label>Nombre corto</Label><Input value={shortName} onChange={(e) => setShortName(e.target.value)} /></div>
      <div className="space-y-1"><Label>Ciudad</Label><Input value={city} onChange={(e) => setCity(e.target.value)} /></div>
      <ColorFields primary={primary} setPrimary={setPrimary} secondary={secondary} setSecondary={setSecondary} />
      <div className="space-y-1"><Label>Logo</Label><input type="file" accept="image/*" className="text-sm" onChange={onLogo} /></div>
      <ModuleToggles modules={modules} onToggle={(code, enable) => toggleMod.mutate({ code, enable })} />
      {error && <div className="text-sm text-danger">{error}</div>}
      <Button className="w-full" disabled={save.isPending} onClick={submit}>{save.isPending ? 'Guardando...' : 'Guardar'}</Button>
    </div>
  );
}