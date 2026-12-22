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
import { Pencil, Power } from 'lucide-react';
import { clubsApi, type Division } from '@/api/endpoints/clubs';
import { useCtxStore } from '@/stores/context.store';
import { useMeContext } from '@/hooks/usePermissions';
import { useAuthStore } from '@/stores/auth.store';
import { PhotoObjectivesPanel } from '@/components/common/PhotoObjectivesPanel';
import { validateFields, type FieldErrors } from '@/lib/form';

const KIND_LABELS: Record<string, string> = { school: 'Escolar', youth: 'Inferior', reserve: 'Reserva', senior: 'Mayor' };
const BRANCH_LABELS: Record<string, string> = { male: 'Masculino', female: 'Femenino', mixed: 'Mixto' };

type FormState = { id?: string; branch: string; name: string; kind: string; birthYearFrom: string; birthYearTo: string; categoryCode: string; sortOrder: string; isPaid: boolean; monthlyFee: string };
const emptyForm: FormState = { branch: 'male', name: '', kind: 'youth', birthYearFrom: '', birthYearTo: '', categoryCode: '', sortOrder: '', isPaid: false, monthlyFee: '' };
const INFERIOR_KINDS = ['school', 'youth'];
function FieldError({ message }: { message?: string }) { return message ? <div className="text-xs text-danger mt-1">{message}</div> : null; }

export function DivisionsPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const me = useMeContext();
  const tenantId = useCtxStore((s) => s.tenantId);
  const tenant = me.data?.tenants.find((t) => t.id === tenantId);
  const club = tenant?.clubs.find((c) => c.id === clubId);
  const user = useAuthStore((st) => st.user);
  const isTenantAdmin = tenant?.role === 'owner' || tenant?.role === 'admin' || !!user?.isPlatformAdmin;
  const canManage = !!club && (isTenantAdmin || club.isClubAdmin || (club.clubPerms ?? []).includes('club.manage') || (club.clubPerms ?? []).includes('*'));
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const q = useQuery({ queryKey: ['divisions', clubId], queryFn: () => clubsApi.divisions(clubId!), enabled: !!clubId && canManage });

  const save = useMutation({
    mutationFn: async (f: FormState) => {
      const body: any = {
        branch: f.branch,
        name: f.name.trim(),
        kind: f.kind,
        birthYearFrom: f.birthYearFrom ? Number(f.birthYearFrom) : undefined,
        birthYearTo: f.birthYearTo ? Number(f.birthYearTo) : undefined,
        categoryCode: f.categoryCode.trim() || undefined,
        sortOrder: f.sortOrder ? Number(f.sortOrder) : undefined,
        isPaid: INFERIOR_KINDS.includes(f.kind) ? f.isPaid : false,
        monthlyFee: INFERIOR_KINDS.includes(f.kind) && f.isPaid && f.monthlyFee ? f.monthlyFee : undefined,
      };
      if (f.id) return clubsApi.updateDivision(clubId!, f.id, body);
      return clubsApi.createDivision(clubId!, body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['divisions', clubId] }); setOpen(false); setError(null); setFieldErrors({}); },
    onError: (e: any) => setError(e?.message ?? 'Error al guardar'),
  });

  const toggle = useMutation({
    mutationFn: async (d: Division) => d.isActive ? clubsApi.deactivateDivision(clubId!, d.id) : clubsApi.activateDivision(clubId!, d.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['divisions', clubId] }),
    onError: (e: any) => setError(e?.message ?? 'Error'),
  });

  function openCreate() { setForm(emptyForm); setError(null); setFieldErrors({}); setOpen(true); }
  function openEdit(d: Division) {
    setForm({ id: d.id, branch: d.branch, name: d.name, kind: d.kind, birthYearFrom: d.birthYearFrom?.toString() ?? '', birthYearTo: d.birthYearTo?.toString() ?? '', categoryCode: d.categoryCode ?? '', sortOrder: d.sortOrder?.toString() ?? '', isPaid: d.isPaid ?? false, monthlyFee: d.monthlyFee ?? '' });
    setError(null); setFieldErrors({}); setOpen(true);
  }

  function submit() {
    const errs = validateFields({ name: [[form.name, 'Nombre es requerido']] });
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    setError(null);
    save.mutate(form);
  }

  return (
    <div>
      <PageHeader title="Divisiones" description="Crea y gestiona las divisiones del club (mayor e inferiores)" />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !canManage && <EmptyState title="Sin permiso" description="Necesitas permiso de gestión de club para administrar divisiones." />}
      {clubId && canManage && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button onClick={openCreate}>Nueva división</Button>
          </div>
          {error && !open && <div className="text-sm text-danger">{error}</div>}
          {q.isLoading && <div className="text-muted">Cargando...</div>}
          {q.error && <ErrorState message={(q.error as any)?.message} onRetry={() => q.refetch()} />}
          {q.data?.length === 0 && <EmptyState title="Sin divisiones" description="Crea la primera división." />}
          {q.data?.map((d) => (
            <Card key={d.id}><CardContent className="p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold truncate">{d.name} <span className="text-muted font-normal">· {BRANCH_LABELS[d.branch] ?? d.branch}</span></div>
                <div className="text-xs text-muted truncate">
                  {KIND_LABELS[d.kind] ?? d.kind}
                  {d.birthYearFrom || d.birthYearTo ? ` · ${d.birthYearFrom ?? '...'}-${d.birthYearTo ?? '...'}` : ''}
                  {d.categoryCode ? ` · ${d.categoryCode}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge className={d.isActive ? 'bg-success text-white' : 'bg-slate-200 text-slate-700 border border-slate-300'}>{d.isActive ? 'Activa' : 'Inactiva'}</Badge>
                {canManage && <button className="text-primary hover:opacity-80" aria-label="Activar/Desactivar" disabled={toggle.isPending} onClick={() => toggle.mutate(d)}><Power className="h-5 w-5" /></button>}
                {canManage && <button className="text-primary hover:opacity-80" aria-label="Editar" onClick={() => openEdit(d)}><Pencil className="h-5 w-5" /></button>}
              </div>
            </CardContent></Card>
          ))}
        </div>
      )}
      {clubId && <div className="mt-4"><PhotoObjectivesPanel clubId={clubId} title="Objetivos de la división" /></div>}

      <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false); }}>
        <DialogContent>
          <DialogHeader title={form.id ? 'Editar división' : 'Nueva división'} />
          <div className="space-y-3">
            {error && <div className="text-sm text-danger">{error}</div>}
            <div className="space-y-1"><Label>Nombre *</Label><Input value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setFieldErrors((p) => ({ ...p, name: '' })); }} placeholder="Sub-15, Mayor, etc." />{fieldErrors.name && <FieldError message={fieldErrors.name} />}</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label>Rama</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
                  <option value="male">Masculino</option><option value="female">Femenino</option><option value="mixed">Mixto</option>
                </select>
              </div>
              <div className="space-y-1"><Label>Tipo</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  <option value="senior">Mayor</option><option value="youth">Inferior</option><option value="school">Escolar</option><option value="reserve">Reserva</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label>Año nac. desde</Label><Input type="number" value={form.birthYearFrom} onChange={(e) => setForm({ ...form, birthYearFrom: e.target.value })} placeholder="2010" /></div>
              <div className="space-y-1"><Label>Año nac. hasta</Label><Input type="number" value={form.birthYearTo} onChange={(e) => setForm({ ...form, birthYearTo: e.target.value })} placeholder="2012" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label>Código categoría</Label><Input value={form.categoryCode} onChange={(e) => setForm({ ...form, categoryCode: e.target.value })} placeholder="SUB-15" /></div>
              <div className="space-y-1">
                <Label title="Orden de listado">Orden (opcional)</Label>
                <Input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
                <div className="text-xs text-muted">Orden de aparición en la lista (de menor a mayor). Deja vacío para usar el orden automático.</div>
              </div>
            </div>
            {INFERIOR_KINDS.includes(form.kind) && (
              <div className="rounded-sm border border-border p-2 space-y-2 bg-slate-50">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.isPaid} onChange={(e) => setForm({ ...form, isPaid: e.target.checked })} />
                  División de paga (mensualidad)
                </label>
                {form.isPaid && <div className="space-y-1"><Label>Mensualidad</Label><Input type="number" value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} placeholder="0.00" /></div>}
                <div className="text-xs text-muted">Los jugadores de esta división aparecerán en Finanzas como clientes que pagan mes a mes.</div>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <Button className="flex-1" disabled={save.isPending || !form.name.trim()} onClick={() => save.mutate(form)}>
                {save.isPending ? 'Guardando...' : 'Guardar'}
              </Button>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
            </div>
            <div className="text-xs text-muted">El rango de años define la elegibilidad por edad. Para la división mayor puedes dejar ambos vacíos.</div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}



