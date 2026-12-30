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
import { Checkbox } from '@/components/ui/checkbox';
import { athletesApi } from '@/api/endpoints/athletes';
import { photoObjectivesApi } from '@/api/endpoints/photoObjectives';
import { uploadFile } from '@/api/endpoints/files';
import { filesApi } from '@/api/endpoints/files';
import { useCtxStore } from '@/stores/context.store';
import { useMeContext } from '@/hooks/usePermissions';
import { useAuthStore } from '@/stores/auth.store';
import { AvatarName } from '@/components/common/AvatarName';
import { Link2, Pencil, Power, Share2, Copy, BarChart3 } from 'lucide-react';
import { AthleteStatsModal } from '@/features/health-progress/AthleteStatsModal';

function ageOn(dateStr: string): number {
  if (!dateStr) return 0;
  const b = new Date(dateStr); const t = new Date();
  let a = t.getFullYear() - b.getFullYear();
  const m = t.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && t.getDate() < b.getDate())) a--;
  return a;
}

export function RosterPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const setCtx = useCtxStore((s) => s.set);
  const me = useMeContext();
  const tenant = me.data?.tenants.find((t) => t.clubs.some((c) => c.id === clubId));
  const clubCtx = tenant?.clubs.find((c) => c.id === clubId);
  const registerLink = clubCtx && tenant ? `${window.location.origin}/a/register?c=${tenant.slug}.${clubCtx.slug}` : '';
  const divisions = clubCtx?.divisions ?? [];
  const division = divisions.find((d) => d.id === divisionId);

  const [step, setStep] = useState(1);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [doc, setDoc] = useState('');
  const [email, setEmail] = useState('');
  const [birth, setBirth] = useState('');
  const [sex, setSex] = useState('male');
  const [guardian, setGuardian] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [jersey, setJersey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editJersey, setEditJersey] = useState('');
  const [editRid, setEditRid] = useState<string | null>(null);
  const [jerseyOpen, setJerseyOpen] = useState(false);
  const [jerseyRid, setJerseyRid] = useState<string | null>(null);
  const [jerseyAthleteId, setJerseyAthleteId] = useState<string | null>(null);
  const [jerseyValue, setJerseyValue] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [eligibleDiv, setEligibleDiv] = useState('');
  const [targetDiv, setTargetDiv] = useState('');
  const [wizardKind, setWizardKind] = useState('senior');
  const [statsAthlete, setStatsAthlete] = useState<any | null>(null);
  const [objAthlete, setObjAthlete] = useState<any | null>(null);
  const user = useAuthStore((s) => s.user);
  const isTenantAdmin = tenant?.role === 'owner' || tenant?.role === 'admin' || !!user?.isPlatformAdmin;
  const isClubAdmin = isTenantAdmin || !!clubCtx?.isClubAdmin;
  const showHealth = !!clubCtx?.modules?.includes('history');
  const hasPerm = (p: string) => !!clubCtx && (isClubAdmin || (clubCtx.clubPerms ?? []).includes(p) || (clubCtx.clubPerms ?? []).includes('*'));
  const canViewHistory = showHealth && hasPerm('history.read');
  const canMedicalRead = canViewHistory || hasPerm('medical.read');
  const canMedicalWrite = hasPerm('medical.write');
  const canPhysicalRead = canViewHistory || hasPerm('physical.read') || hasPerm('physical.write');
  const canPhysicalWrite = hasPerm('physical.write');
  const canRosterWrite = hasPerm('roster.write');

  const q = useQuery({ queryKey: ['athletes', clubId, divisionId], queryFn: () => athletesApi.list(clubId!, { divisionId: divisionId ?? undefined }), enabled: !!clubId });
  const allQ = useQuery({ queryKey: ['athletes-all', clubId], queryFn: () => athletesApi.list(clubId!), enabled: !!clubId });
  const addExisting = useMutation({ mutationFn: ({ athleteId, targetDiv }: { athleteId: string; targetDiv: string }) => athletesApi.addToRoster(clubId!, athleteId, { divisionId: targetDiv, joinedOn: new Date().toISOString().slice(0, 10) }), onSuccess: () => { q.refetch(); allQ.refetch(); } });
  const lookup = useMutation({
    mutationFn: () => athletesApi.lookup(clubId!, { documentNumber: doc, documentType: 'CI' }),
    onSuccess: (r) => {
      if (outOfRange) { setError('Fuera del rango de la categoría'); return; }
      if (r.exists && r.athleteId && targetDiv) {
        athletesApi.addToRoster(clubId!, r.athleteId, { divisionId: targetDiv, joinedOn: new Date().toISOString().slice(0, 10) })
          .then(() => { qc.invalidateQueries({ queryKey: ['athletes', clubId, divisionId] }); allQ.refetch(); setDoc(''); setWizardOpen(false); setStep(0); setTargetDiv(''); })
          .catch((e: any) => setError(e?.data?.error?.message ?? 'Error'));
      } else if (r.exists) setError(r.inThisClub ? 'Ya está en este club' : 'Atleta existente');
      else { setError(null); setStep(isMinor ? 2 : 3); }
    },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });
  const create = useMutation({
    mutationFn: (body: any) => athletesApi.create(clubId!, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['athletes', clubId, divisionId] }); setStep(1); setFirstName(''); setLastName(''); setDoc(''); setGuardian(''); setGuardianPhone(''); setBirth(''); setEmail(''); },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });
  const update = useMutation({
    mutationFn: async (body: any) => { const r = await athletesApi.update(clubId!, editId!, body); if (editRid) await athletesApi.updateRoster(clubId!, editRid, { jerseyNumber: editJersey ? Number(editJersey) : null }); return r; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['athletes', clubId, divisionId] }); setEditId(null); setError(null); },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });

  const setJerseyMutation = useMutation({
    mutationFn: async ({ rid, jersey }: { rid: string; jersey: number | null }) => {
      await athletesApi.updateRoster(clubId!, rid, { jerseyNumber: jersey });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['athletes', clubId, divisionId] }); setJerseyOpen(false); setError(null); },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });

  const setAthleteStatus = useMutation({
    mutationFn: async ({ athleteId, status }: { athleteId: string; status: 'active' | 'inactive' }) => {
      await athletesApi.update(clubId!, athleteId, { status });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['athletes', clubId, divisionId] }); allQ.refetch(); setError(null); },
    onError: (e: any) => setError(e?.data?.error?.message ?? 'Error'),
  });

  const isMinor = ageOn(birth) < 18;
  const currentYear = new Date().getFullYear();
  const targetDivision = divisions.find((d) => d.id === (targetDiv || divisionId)) ?? division;
  const minDate = targetDivision?.birthYearFrom ? `${targetDivision.birthYearFrom}-01-01` : undefined;
  const maxDate = targetDivision?.birthYearTo ? `${targetDivision.birthYearTo}-12-31` : `${currentYear}-12-31`;
  const outOfRange = Boolean(birth && ((minDate && birth < minDate) || (maxDate && birth > maxDate)));
  const wizardDivs = divisions.filter((d) => d.branch === sex && (wizardKind === 'senior' ? d.kind === 'senior' : d.kind !== 'senior'));

  function startEdit(a: any) {
    setEditId(a.id); setEditRid(a.rosterEntry?.id ?? null); setEditJersey(a.rosterEntry?.jerseyNumber?.toString() ?? ''); setFirstName(a.firstName); setLastName(a.lastName); setDoc(a.documentNumber);
    setBirth(a.birthDate); setSex(a.sex); setEmail(a.email ?? ''); setError(null);
  }

  return (
    <div>
      <PageHeader title="Plantilla" />
      {clubId && registerLink && (
        <div className="mb-4 flex items-center justify-between gap-2">
          <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0" onClick={() => setRegisterOpen(true)}>
            <Link2 className="h-4 w-4" />
            Link de registro
          </Button>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <Checkbox checked={showInactive} onCheckedChange={setShowInactive} aria-label="Mostrar inactivos" />
            <span>Mostrar inactivos</span>
          </label>
        </div>
      )}
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && !divisionId && (
        <Card className="mb-4"><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-2">
          <Label>División:</Label>
          <select className="h-10 w-full sm:w-auto rounded-sm border border-border bg-white px-2" value="" onChange={(e) => setCtx({ divisionId: e.target.value })}>
            <option value="">Selecciona una división...</option>
            {divisions.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.branch})</option>)}
          </select>
          {divisions.length === 0 && <span className="text-sm text-muted">Crea divisiones en Clubes.</span>}
        </CardContent></Card>
      )}
      {clubId && divisionId && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-3">
            {q.isLoading && <div className="text-muted">Cargando...</div>}
            {q.error && <ErrorState message={(q.error as any)?.message} onRetry={() => q.refetch()} />}
            <Input placeholder="Buscar por nombre, CI o dorsal..." value={search} onChange={(e) => setSearch(e.target.value)} />
            {(q.data ?? []).filter((a) => {
              const t = search.trim().toLowerCase();
              if (!t) return true;
              return `${a.firstName} ${a.lastName}`.toLowerCase().includes(t)
                || a.documentNumber?.toLowerCase().includes(t)
                || a.rosterEntry?.jerseyNumber?.toString().includes(t);
            }).length === 0 && search.trim() && <EmptyState title="Sin resultados" description="No hay atletas que coincidan con la búsqueda." />}
            {q.data?.length === 0 && <EmptyState title="Sin atletas" description="Agrega el primer atleta." />}
            {(q.data ?? []).filter((a) => {
              const isActive = (a as any).status !== 'inactive';
              if (!showInactive && !isActive) return false;
              const t = search.trim().toLowerCase();
              if (!t) return true;
              return `${a.firstName} ${a.lastName}`.toLowerCase().includes(t)
                || a.documentNumber?.toLowerCase().includes(t)
                || a.rosterEntry?.jerseyNumber?.toString().includes(t);
            }).map((a) => {
              const isActive = (a as any).status !== 'inactive';
              return (
              <Card key={a.id}><CardContent className="p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AvatarName firstName={a.firstName} lastName={a.lastName} avatarUrl={a.avatarUrl} size={32} />
<div className="min-w-0">
                  <div className="font-semibold truncate">{a.firstName} {a.lastName}</div>
                  <div className="text-xs text-muted truncate">CI {a.documentNumber}{a.email ? ` · ${a.email}` : ''}</div>
                  <div className="mt-0.5 flex items-center gap-1">
                    <Badge className="px-1.5 py-0 text-[10px] bg-muted text-white">{a.age ?? ageOn(a.birthDate)} años</Badge>
                    {a.googleSub && <Badge className="px-1.5 py-0 text-[10px] bg-success text-white">Registrado</Badge>}
                    {!isActive && <Badge className="px-1.5 py-0 text-[10px] bg-danger text-white">Inactivo</Badge>}
                    {a.injuryStatus === 'active' && <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-danger/10 text-danger text-[11px] font-bold" title={`Lesionado${a.injuryLabel ? `: ${a.injuryLabel}` : ''}. No convocable.`} aria-label="Lesionado">+</span>}
                    {a.injuryStatus === 'recovery' && <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-success/10 text-success text-[11px] font-bold" title={`En rehabilitación${a.injuryLabel ? `: ${a.injuryLabel}` : ''}. Convocable, no recomendado.`} aria-label="En rehabilitación">+</span>}
                  </div>
                </div>
              </div>
              <div className="grid shrink-0 grid-cols-2 gap-x-1 gap-y-1" aria-label="Acciones del jugador">
                <div className="flex h-9 items-center justify-start">
                  {a.rosterEntry?.id ? (
                    <button aria-label="Cambiar dorsal" className="text-primary hover:opacity-80 disabled:opacity-40" disabled={!canRosterWrite} onClick={() => { setJerseyRid(a.rosterEntry.id); setJerseyAthleteId(a.id); setJerseyValue(a.rosterEntry.jerseyNumber?.toString() ?? ''); setJerseyOpen(true); setError(null); }}>
                      <Badge>#{a.rosterEntry?.jerseyNumber ?? '-'}</Badge>
                    </button>
                  ) : (
                    <Badge>#{a.rosterEntry?.jerseyNumber ?? '-'}</Badge>
                  )}
                </div>
                <div className="flex h-9 items-center justify-end">
                  <button className="flex h-9 w-9 items-center justify-center text-primary hover:opacity-80 disabled:opacity-40" aria-label="Editar" disabled={!canRosterWrite} onClick={() => startEdit(a)}><Pencil className="h-5 w-5" /></button>
                </div>
                <div className="flex h-9 items-center justify-start">
                  {showHealth && (
                    <button type="button" className="flex h-9 w-9 items-center justify-center text-primary hover:opacity-80" aria-label="Estadísticas" title="Salud y progreso" onClick={() => setStatsAthlete(a)}>
                      <BarChart3 className="h-5 w-5" />
                    </button>
                  )}
                </div>
                <div className="flex h-9 items-center justify-end">
                  <button
                    type="button"
                    disabled={setAthleteStatus.isPending || !canRosterWrite}
                    aria-label={isActive ? 'Desactivar atleta' : 'Activar atleta'}
                    title={isActive ? 'Desactivar atleta' : 'Activar atleta'}
                    onClick={() => setAthleteStatus.mutate({ athleteId: a.id, status: isActive ? 'inactive' : 'active' })}
                    className={`flex h-[25px] w-[25px] items-center justify-center rounded-full border-2 bg-white hover:opacity-80 disabled:opacity-50 ${isActive ? 'border-success text-success' : 'border-danger text-danger'}`}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {canRosterWrite && <div className="mt-2 flex items-center gap-2"><AthleteObjCircle clubId={clubId!} athleteId={a.id} divisionId={divisionId} onClick={() => setObjAthlete(a)} /></div>}
              </CardContent></Card>
              );
            })}
          {division && (() => {
            const otherDivs = divisions.filter((d) => d.id !== divisionId);
            const currentIds = new Set((q.data ?? []).map((a: any) => a.id));
            const candidates = eligibleDiv
              ? (allQ.data ?? []).filter((a: any) =>
                  a.rosterEntry?.divisionId === eligibleDiv &&
                  (!division.birthYearFrom || Number(a.birthDate.slice(0, 4)) >= division.birthYearFrom) &&
                  (!division.birthYearTo || Number(a.birthDate.slice(0, 4)) <= division.birthYearTo) &&
                  (division.branch === 'mixed' || division.branch === a.sex))
              : [];
            return (
              <Card><CardContent className="p-4 space-y-2">
                <h3 className="font-semibold">Traer de otra división</h3>
                <select className="h-10 w-full rounded-sm border border-border bg-white px-2" value={eligibleDiv} onChange={(e) => setEligibleDiv(e.target.value)}>
                  <option value="">Selecciona una división...</option>
                  {otherDivs.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.branch === 'mixed' ? 'Mixto' : d.branch === 'male' ? 'M' : 'F'})</option>)}
                </select>
                {eligibleDiv && candidates.length === 0 && <div className="text-xs text-muted">Sin jugadores elegibles de esa división.</div>}
                {candidates.map((a: any) => {
                  const alreadyAdded = currentIds.has(a.id);
                  return (
                    <div key={a.id} className="flex items-center justify-between gap-2 text-sm border-b border-border py-1">
                      <span className="truncate">{a.firstName} {a.lastName} · {a.birthDate}</span>
                      {alreadyAdded ? (
                        <Button size="sm" variant="outline" disabled>Agregado</Button>
                      ) : (
                        <Button size="sm" variant="outline" disabled={addExisting.isPending} onClick={() => addExisting.mutate({ athleteId: a.id, targetDiv: divisionId! })}>Agregar</Button>
                      )}
                    </div>
                  );
                })}
              </CardContent></Card>
            );
          })()}
          </div>

          <Card><CardContent className="p-4 space-y-3">
            <div className="text-sm text-muted">Asistente de alta en 3 pasos</div>
            <Button className="w-full" disabled={!canRosterWrite} title={!canRosterWrite ? 'Sin permiso de edición' : undefined} onClick={() => { setStep(0); setTargetDiv(''); setWizardOpen(true); setError(null); }}>Agregar jugador a la plantilla</Button>
            <div className="text-xs text-muted">{division?.name}{minDate || maxDate ? ` · ${division?.birthYearFrom ?? '?'}-${division?.birthYearTo ?? currentYear}` : ''}</div>
          </CardContent></Card>
        </div>
      )}

      <Dialog open={wizardOpen} onOpenChange={(o) => { if (!o) setWizardOpen(false); }}>
        <DialogContent>
          <DialogHeader title="Agregar jugador a la plantilla" />
          <div className="flex gap-2 text-sm mb-2">
            {[0, 1, 2, 3].map((s) => <span key={s} className={step === s ? 'font-bold text-primary' : 'text-muted'}>{s === 0 ? 'Categoría' : `Paso ${s}`}</span>)}
          </div>
          {error && <div className="text-sm text-danger mb-2">{error}</div>}

          {step === 0 && (
            <div className="space-y-3">
              <div className="space-y-1"><Label>Sexo</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={sex} onChange={(e) => { setSex(e.target.value); setTargetDiv(''); }}>
                  <option value="male">Masculino</option><option value="female">Femenino</option>
                </select>
              </div>
              <div className="space-y-1"><Label>Tipo de plantilla</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={wizardKind} onChange={(e) => { setWizardKind(e.target.value); setTargetDiv(''); }}>
                  <option value="senior">Mayor</option><option value="youth">Divisiones inferiores</option>
                </select>
              </div>
              <div className="space-y-1"><Label>División</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={targetDiv} onChange={(e) => setTargetDiv(e.target.value)}>
                  <option value="">Selecciona una división...</option>
                  {wizardDivs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.birthYearFrom || d.birthYearTo ? ` (${d.birthYearFrom ?? '...'}-${d.birthYearTo ?? '...'})` : ''}</option>)}
                </select>
                {wizardDivs.length === 0 && <div className="text-xs text-muted">No hay divisiones de este tipo. Créalas en Divisiones.</div>}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button className="flex-1" disabled={!targetDiv} onClick={() => { setStep(1); setError(null); }}>Continuar</Button>
                <Button variant="ghost" onClick={() => setWizardOpen(false)}>Cerrar</Button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <div className="space-y-1"><Label>Documento</Label><Input value={doc} onChange={(e) => setDoc(e.target.value)} /></div>
              <div className="space-y-1"><Label>Email (cuenta Google)</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="athlete@gmail.com" /></div>
              <div className="space-y-1"><Label>Nombre</Label><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
              <div className="space-y-1"><Label>Apellido</Label><Input value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
              <div className="space-y-1"><Label>Nacimiento</Label><Input type="date" min={minDate} max={maxDate} value={birth} onChange={(e) => setBirth(e.target.value)} />
                {(minDate || maxDate) && <div className="text-xs text-muted">Rango: {minDate ?? '...'} a {maxDate}{birth ? ` · edad ${ageOn(birth)}` : ''}</div>}
                {outOfRange && <div className="text-xs text-danger">El atleta no pertenece a esta categoría.</div>}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button className="flex-1" disabled={!doc || outOfRange} onClick={() => lookup.mutate()}>Buscar por documento</Button>
                <Button variant="ghost" onClick={() => setStep(0)}>Atrás</Button>
              </div>
            </div>
          )}

          {step === 2 && isMinor && (
            <div className="space-y-3">
              <div className="text-sm text-muted">El atleta es menor de 18 → tutor obligatorio.</div>
              <div className="space-y-1"><Label>Nombre del tutor</Label><Input value={guardian} onChange={(e) => setGuardian(e.target.value)} /></div>
              <div className="space-y-1"><Label>Teléfono</Label><Input value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} /></div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button className="flex-1" disabled={!guardian || !guardianPhone} onClick={() => setStep(3)}>Continuar</Button>
                <Button variant="ghost" onClick={() => setStep(1)}>Atrás</Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="space-y-1"><Label>Dorsal</Label><Input value={jersey} onChange={(e) => setJersey(e.target.value)} /></div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button className="flex-1" disabled={create.isPending || outOfRange}
                  onClick={() => create.mutate({
                    firstName, lastName, documentType: 'CI', documentNumber: doc, birthDate: birth, sex, email: email || undefined,
                    guardians: isMinor && guardian ? [{ fullName: guardian, relationship: 'tutor', phone: guardianPhone, isPrimary: true }] : [],
                    roster: { divisionId: targetDiv || divisionId, joinedOn: new Date().toISOString().slice(0, 10), jerseyNumber: jersey ? Number(jersey) : undefined },
                  }, { onSuccess: () => { setWizardOpen(false); setStep(0); setTargetDiv(''); } })}>
                  {create.isPending ? 'Guardando...' : 'Inscribir atleta'}
                </Button>
                <Button variant="ghost" onClick={() => setStep(isMinor ? 2 : 1)}>Atrás</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={jerseyOpen} onOpenChange={(o) => { if (!o) setJerseyOpen(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader title={`Elegir dorsal`} />
          <div className="grid grid-cols-10 gap-1.5 max-h-[60vh] overflow-y-auto">
            {Array.from({ length: 99 }, (_, i) => i + 1).map((n) => {
              const used = (q.data ?? []).some((a: any) => a.rosterEntry?.id && a.rosterEntry.id !== jerseyRid && a.rosterEntry.jerseyNumber === n);
              const selected = jerseyValue === String(n);
              return (
                <button
                  key={n}
                  disabled={used || setJerseyMutation.isPending}
                  onClick={() => setJerseyValue(String(n))}
                  className={
                    'h-8 w-8 rounded-full text-xs flex items-center justify-center border ' +
                    (used ? 'bg-muted/60 text-muted/70 line-through cursor-not-allowed border-border'
                      : selected ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-white text-foreground border-border hover:border-primary')
                  }
                >{n}</button>
              );
            })}
          </div>
          {error && <div className="text-sm text-danger mt-2">{error}</div>}
          <div className="flex flex-col sm:flex-row gap-2 mt-3">
            <Button className="flex-1" disabled={!jerseyValue || setJerseyMutation.isPending}
              onClick={() => jerseyRid && setJerseyMutation.mutate({ rid: jerseyRid, jersey: Number(jerseyValue) })}>
              {setJerseyMutation.isPending ? 'Guardando...' : 'Guardar dorsal'}
            </Button>
            <Button variant="ghost" onClick={() => setJerseyOpen(false)}>Cancelar</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={registerOpen} onOpenChange={(o) => { if (!o) setRegisterOpen(false); }}>
        <DialogContent>
          <DialogHeader title="Link de registro" />
          <div className="space-y-3">
            <div className="text-sm text-muted">Comparte este enlace con los jugadores del club para que se registren con su cuenta Google.</div>
            <div className="break-all rounded-sm border border-border bg-slate-50 p-3 text-sm">{registerLink}</div>
            {error && <div className="text-sm text-danger">{error}</div>}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="flex-1" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(registerLink);
                  setError(null);
                  setRegisterOpen(false);
                } catch {
                  setError('No se pudo copiar. Mantén presionado el enlace para copiarlo.');
                }
              }}>
                <Copy className="h-4 w-4" />
                Copiar al portapapeles
              </Button>
              <Button variant="outline" className="flex-1" onClick={async () => {
                const payload = { title: 'Registro de jugador', text: 'Regístrate en el club con tu cuenta Google para completar tus datos.', url: registerLink };
                const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
                try {
                  if (typeof nav.share === 'function') {
                    await nav.share(payload);
                  } else if (nav.clipboard?.writeText) {
                    await nav.clipboard.writeText(`${payload.text}\n${payload.url}`);
                    setRegisterOpen(false);
                  }
                } catch {
                  // El usuario canceló el diálogo de compartir.
                }
              }}>
                <Share2 className="h-4 w-4" />
                Compartir
              </Button>
              <Button variant="ghost" onClick={() => setRegisterOpen(false)}>Cerrar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editId} onOpenChange={(o) => { if (!o) setEditId(null); }}>
        <DialogContent>
          <DialogHeader title="Editar atleta" />
          <div className="space-y-3">
            <div className="space-y-1"><Label>Nombre</Label><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Apellido</Label><Input value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Documento</Label><Input value={doc} onChange={(e) => setDoc(e.target.value)} /></div>
            <div className="space-y-1"><Label>Email (cuenta Google)</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-1"><Label>Nacimiento</Label><Input type="date" min={minDate} max={maxDate} value={birth} onChange={(e) => setBirth(e.target.value)} /></div>
            <div className="space-y-1"><Label>Sexo</Label>
              <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={sex} onChange={(e) => setSex(e.target.value)}>
                <option value="male">Masculino</option><option value="female">Femenino</option>
              </select>
            </div>
            {update.error && <div className="text-sm text-danger">{(update.error as any)?.data?.error?.message ?? 'Error'}</div>}
            <div className="flex flex-col sm:flex-row gap-2">
              <Button className="flex-1" disabled={update.isPending} onClick={() => update.mutate({ firstName, lastName, documentType: 'CI', documentNumber: doc, birthDate: birth, sex, email: email || undefined })}>
                {update.isPending ? 'Guardando...' : 'Guardar cambios'}
              </Button>
              <Button variant="ghost" onClick={() => setEditId(null)}>Cancelar</Button>
            </div>
            <div className="text-xs text-muted">Si cambias el email, el atleta deberá verificar su nueva cuenta Google en el próximo check-in.</div>
          </div>
        </DialogContent>
      </Dialog>


      <Dialog open={!!objAthlete} onOpenChange={(o) => { if (!o) setObjAthlete(null); }}>
        <DialogContent>
          <DialogHeader title={objAthlete ? 'Objetivos/Docs: ' + objAthlete.firstName + ' ' + objAthlete.lastName : 'Objetivos'} />
          {objAthlete && clubId && <AthleteObjectives clubId={clubId} athlete={objAthlete} divisionId={divisionId} />}
        </DialogContent>
      </Dialog>

      {statsAthlete && clubId && (
        <AthleteStatsModal
          open={!!statsAthlete}
          onOpenChange={(o) => { if (!o) setStatsAthlete(null); }}
          clubId={clubId}
          athlete={statsAthlete}
          canMedicalRead={canMedicalRead}
          canMedicalWrite={canMedicalWrite}
          canPhysicalRead={canPhysicalRead}
          canPhysicalWrite={canPhysicalWrite}
        />
      )}
    </div>
  );
}

function AthleteObjCircle({ clubId, athleteId, divisionId, onClick }: { clubId: string; athleteId: string; divisionId: string | null; onClick: () => void }) {
  const q = useQuery({ queryKey: ['photo-obj-ath', clubId, athleteId], queryFn: () => photoObjectivesApi.list(clubId, { scope: 'athlete', athleteId, divisionId: divisionId || undefined }) });
  const objs = q.data ?? [];
  const total = objs.length;
  const done = objs.filter((o: any) => (o.current ?? 0) >= (o.target ?? o.targetCount ?? 1)).length;
  const pct = total > 0 ? (done / total) * 100 : 0;
  const r = 14;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;
  return (
    <button onClick={onClick} className="flex items-center gap-2">
      <svg width="36" height="36" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r={r} fill="none" stroke="#e2e8f0" strokeWidth="4" />
        <circle cx="18" cy="18" r={r} fill="none" stroke="#059669" strokeWidth="4" strokeDasharray={dash + ' ' + c} strokeLinecap="round" transform="rotate(-90 18 18)" />
        <text x="18" y="22" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0f172a">{done}/{total}</text>
      </svg>
      <span className="text-xs text-primary">Objetivos/Docs</span>
    </button>
  );
}

function AthleteObjectiveRow({ o, clubId, athleteId, uploading, onUpload }: { o: any; clubId: string; athleteId: string; uploading: string | null; onUpload: (o: any, f: File) => void }) {
  const filesQ = useQuery({ queryKey: ['obj-files', clubId, o.id], queryFn: () => photoObjectivesApi.files(clubId, o.id) });
  const qc = useQueryClient();
  async function viewFile(fileId: string) {
    const r = await filesApi.url(fileId);
    window.open(r.url, '_blank');
  }
  async function removeFile(fileId: string) {
    await photoObjectivesApi.unlinkFile(clubId, o.id, fileId);
    qc.invalidateQueries({ queryKey: ['obj-files', clubId, o.id] });
    qc.invalidateQueries({ queryKey: ['photo-obj-ath', clubId, athleteId] });
  }
  return (
    <div className="space-y-1 border border-border rounded p-2">
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium">{o.name} <span className="text-xs text-muted">({o.kind})</span></div>
        <div className="text-xs text-muted">{(filesQ.data?.length ?? 0)}/{o.target ?? o.targetCount}</div>
      </div>
      <div className="h-2 w-full rounded bg-muted overflow-hidden"><div className="h-full" style={{ width: Math.min(100, ((filesQ.data?.length ?? 0)/(o.target||o.targetCount||1)*100)) + '%', background: (filesQ.data?.length ?? 0) >= (o.target ?? o.targetCount ?? 1) ? '#16a34a' : '#059669' }} /></div>
      <div className="space-y-1">
        {(filesQ.data ?? []).map((f: any) => (
          <div key={f.fileId} className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate">{f.originalName}</span>
            <div className="flex gap-2">
              <button className="text-primary" onClick={() => viewFile(f.fileId)}>Ver</button>
              <button className="text-danger" onClick={() => removeFile(f.fileId)}>Eliminar</button>
            </div>
          </div>
        ))}
      </div>
      <input type="file" className="text-xs" disabled={uploading === o.id} onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(o, f); }} />
    </div>
  );
}

function AthleteObjectives({ clubId, athlete, divisionId }: { clubId: string; athlete: any; divisionId: string | null }) {
  const qc = useQueryClient();
  const objs = useQuery({ queryKey: ['photo-obj-ath', clubId, athlete.id], queryFn: () => photoObjectivesApi.list(clubId, { scope: 'athlete', athleteId: athlete.id, divisionId: divisionId || undefined }) });
  const [uploading, setUploading] = useState<string | null>(null);
  async function handleUpload(o: any, file: File) {
    setUploading(o.id);
    try {
      const purpose = o.kind === 'document' ? 'athlete_document' : 'athlete_photo_extra';
      const prev = await photoObjectivesApi.files(clubId, o.id).catch(() => []);
      for (const f of (prev || [])) { try { await photoObjectivesApi.unlinkFile(clubId, o.id, f.fileId); } catch {} }
      const fileId = await uploadFile(file, { purpose, clubId });
      await photoObjectivesApi.linkFile(clubId, o.id, fileId, athlete.id);
      qc.invalidateQueries({ queryKey: ['photo-obj-ath', clubId, athlete.id] });
      qc.invalidateQueries({ queryKey: ['obj-files', clubId, o.id] });
      qc.invalidateQueries({ queryKey: ['obj-files-all', clubId] });
    } catch (e: any) {
      alert(e?.message || 'Error');
    } finally { setUploading(null); }
  }
  return (
    <div className="space-y-3">
      {objs.isLoading && <div className="text-muted text-sm">Cargando...</div>}
      {objs.data?.length === 0 && <div className="text-sm text-muted">Sin objetivos de jugador.</div>}
      {objs.data?.map((o: any) => (
        <AthleteObjectiveRow key={o.id} o={o} clubId={clubId} athleteId={athlete.id} uploading={uploading} onUpload={handleUpload} />
      ))}
    </div>
  );
}
