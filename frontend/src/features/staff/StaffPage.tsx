import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { staffApi } from '@/api/endpoints/staff';
import { membersApi, type TenantMember } from '@/api/endpoints/members';
import { useCtxStore } from '@/stores/context.store';
import { useMeContext } from '@/hooks/usePermissions';
import { useAuthStore } from '@/stores/auth.store';
import { validateFields, type FieldErrors } from '@/lib/form';

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };
const PERM_LABEL: Record<string, string> = {
  'club.manage': 'Gestionar club', 'roster.read': 'Ver plantilla', 'roster.write': 'Editar plantilla',
  'staff.read': 'Ver personal', 'staff.write': 'Editar personal', 'competition.read': 'Ver competencias',
  'competition.write': 'Editar competencias', 'match.events.write': 'Eventos partido', 'inventory.read': 'Ver inventario',
  'inventory.write': 'Operar inventario', 'attendance.read': 'Ver asistencia', 'attendance.manage': 'Gestionar asistencia',
  'finance.read': 'Ver finanzas', 'finance.write': 'Operar finanzas', 'history.read': 'Ver históricos',
  'medical.read': 'Ver historia clínica', 'medical.write': 'Editar historia clínica', 'physical.write': 'Registrar antropometría',
  'reports.read': 'Ver reportes',
};

type Row = { key: string; firstName: string; lastName: string; email: string; staff?: any; member?: TenantMember };

export function StaffPage() {
  const qc = useQueryClient();
  const clubId = useCtxStore((s) => s.clubId);
  const tenantId = useCtxStore((s) => s.tenantId);
  const me = useMeContext();
  const user = useAuthStore((s) => s.user);
  const tenant = me.data?.tenants.find((t) => t.id === tenantId);
  const canManage = !!tenant && (tenant.role === 'owner' || tenant.role === 'admin' || !!user?.isPlatformAdmin);

  const [qtext, setQtext] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [edit, setEdit] = useState<Row | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'owner'|'admin'|'member'|'none'>('none');
  const [password, setPassword] = useState('');
  const [memberActive, setMemberActive] = useState(true);
  const [isClubAdmin, setIsClubAdmin] = useState(false);
  const [roleId, setRoleId] = useState('');
  const [permDraft, setPermDraft] = useState<string[]>([]);
  const [addRoleOpen, setAddRoleOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [baseRoleId, setBaseRoleId] = useState('');
  const [newPerms, setNewPerms] = useState<string[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignDiv, setAssignDiv] = useState('');
  const [assignRole, setAssignRole] = useState('');
  const [assignDate, setAssignDate] = useState(new Date().toISOString().slice(0, 10));
  const [assignHead, setAssignHead] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [addErrors, setAddErrors] = useState<FieldErrors>({});
  const [editErrors, setEditErrors] = useState<FieldErrors>({});
  const [roleFieldErrors, setRoleFieldErrors] = useState<FieldErrors>({});

  const staffQ = useQuery({ queryKey: ['staff', clubId], queryFn: () => staffApi.list(clubId!), enabled: !!clubId });
  const membersQ = useQuery({ queryKey: ['members', tenantId], queryFn: () => membersApi.list(tenantId!), enabled: !!tenantId && canManage });
  const rolesQ = useQuery({ queryKey: ['staff-roles', tenantId], queryFn: () => staffApi.roles(tenantId!), enabled: !!tenantId });

  const rows = useMemo<Row[]>(() => {
    const map = new Map<string, Row>();
    for (const s of (staffQ.data ?? [])) {
      const k = (s.email ?? '').toLowerCase();
      map.set(k, { key: k || s.id, firstName: s.firstName, lastName: s.lastName, email: s.email, staff: s });
    }
    for (const m of (membersQ.data ?? [])) {
      const k = (m.email ?? '').toLowerCase();
      const ex = map.get(k);
      const [fn, ...rest] = (m.fullName || '').trim().split(/\s+/);
      if (ex) ex.member = m;
      else map.set(k, { key: k || m.id, firstName: fn || m.fullName || m.email, lastName: rest.join(' '), email: m.email, member: m });
    }
    const t = qtext.trim().toLowerCase();
    return [...map.values()].filter((r) => !t || `${r.firstName} ${r.lastName} ${r.email}`.toLowerCase().includes(t))
      .sort((a,b)=> `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
  }, [staffQ.data, membersQ.data, qtext]);

  const permsOf = (row: Row) => {
    const out = new Set<string>();
    for (const a of (row.staff?.assignments ?? [])) {
      const r = (rolesQ.data ?? []).find((x: any) => x.id === a.staffRoleId);
      for (const p of (r?.permissions ?? [])) out.add(p);
    }
    return [...out];
  };
  const club = tenant?.clubs.find((c) => c.id === clubId);
  const divisions = club?.divisions ?? [];
  const divName = (id: string) => divisions.find((d: any) => d.id === id)?.name ?? id.slice(0, 8);
  const roleName = (id: string) => (rolesQ.data ?? []).find((r: any) => r.id === id)?.name ?? id.slice(0, 8);
  const slugify = (v: string) => v.trim().toLowerCase().normalize('NFD').replace(/\u0301/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || `rol-${Date.now()}`;

  const invalidate = () => { qc.invalidateQueries({ queryKey: ['staff', clubId] }); qc.invalidateQueries({ queryKey: ['members', tenantId] }); qc.invalidateQueries({ queryKey: ['me-context'] }); };

  const createStaff = useMutation({
    mutationFn: async () => {
      const staff = await staffApi.create(clubId!, { firstName, lastName, email, isClubAdmin, assignments: [] });
      if (canManage && tenantId && role !== 'none') await membersApi.add(tenantId, { email, fullName: `${firstName} ${lastName}`.trim(), role, password: password || undefined });
      return staff;
    },
    onSuccess: () => { setAddOpen(false); setFirstName(''); setLastName(''); setEmail(''); setRole('none'); setPassword(''); setIsClubAdmin(false); setAddErrors({}); invalidate(); },
  });

  const createRole = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error('Sin tenant');
      return staffApi.createRole(tenantId, { code: slugify(newRoleName), name: newRoleName.trim(), permissions: newPerms });
    },
    onSuccess: () => { setAddRoleOpen(false); setNewRoleName(''); setBaseRoleId(''); setNewPerms([]); setRoleFieldErrors({}); setRoleError(null); qc.invalidateQueries({ queryKey: ['staff-roles', tenantId] }); },
    onError: (e: any) => setRoleError(e?.data?.error?.message ?? 'Error al crear rol'),
  });

  const addAssignment = useMutation({
    mutationFn: async () => {
      if (!edit?.staff || !assignDiv || !assignRole) throw new Error('Incompleto');
      return staffApi.assign(clubId!, edit.staff.id, { divisionId: assignDiv, staffRoleId: assignRole, startsOn: assignDate, isHead: assignHead });
    },
    onSuccess: () => { setAssignOpen(false); setAssignError(null); invalidate(); },
    onError: (e: any) => setAssignError(e?.data?.error?.message ?? 'Error al asignar rol'),
  });

  const saveEdit = useMutation({
    mutationFn: async () => {
      if (!edit) return;
      const fullName = `${firstName} ${lastName}`.trim();
      if (edit.staff && clubId) await staffApi.update(clubId, edit.staff.id, { firstName, lastName, email, isClubAdmin });
      if (canManage && tenantId) {
        if (role === 'none') {
          if (edit.member?.isActive) await membersApi.update(tenantId, edit.member.id, { isActive: false });
        } else if (edit.member) {
          await membersApi.update(tenantId, edit.member.id, { role, isActive: memberActive });
        } else {
          await membersApi.add(tenantId, { email, fullName, role, password: password || undefined });
        }
      }
    },
    onSuccess: () => { setEdit(null); setPassword(''); setEditErrors({}); invalidate(); qc.invalidateQueries({ queryKey: ['staff-roles', tenantId] }); },
  });

  function openEdit(r: Row) {
    setEdit(r); setFirstName(r.firstName); setLastName(r.lastName); setEmail(r.email);
    setRole((r.member?.role as any) ?? 'none'); setMemberActive(r.member?.isActive ?? true); setPassword('');
    setIsClubAdmin(!!r.staff?.isClubAdmin);
    const currentRoleId = r.staff?.assignments?.[0]?.staffRoleId ?? (rolesQ.data?.[0]?.id ?? '');
    setRoleId(currentRoleId);
    const rr = (rolesQ.data ?? []).find((x:any)=>x.id===currentRoleId);
    setPermDraft(rr?.permissions ?? []);
  }

  return (
    <div>
      <PageHeader title="Personal" description="Personal del club y acceso al sistema (roles y permisos)" action={clubId ? <div className="flex gap-2"><Button variant="outline" onClick={()=>{ setAddRoleOpen(false); setNewRoleName(''); setBaseRoleId(''); setNewPerms([]); setAddRoleOpen(true); }}>Agregar rol</Button><Button onClick={()=>{ setFirstName(''); setLastName(''); setEmail(''); setRole('none'); setPassword(''); setAddOpen(true); }}>Agregar persona</Button></div> : undefined} />
      {!clubId && <EmptyState title="Selecciona un club" description="Elige un club en la barra de contexto." />}
      {clubId && (
        <div className="space-y-3">
          <Input placeholder="Buscar por nombre o email..." value={qtext} onChange={(e)=>setQtext(e.target.value)} />
          {staffQ.isLoading && <div className="text-muted">Cargando...</div>}
          {staffQ.error && <ErrorState message={(staffQ.error as any)?.message} onRetry={() => staffQ.refetch()} />}
          <Card><CardContent className="p-0 overflow-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left">
                <th className="py-2 px-3">Nombre</th>
                <th className="py-2 px-3">Email</th>
                <th className="py-2 px-3">Sistema</th>
                <th className="py-2 px-3">Permisos (staff)</th>
                <th className="py-2 px-3">Estado</th>
                <th className="py-2 px-3 text-right">Acciones</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => {
                  const perms = permsOf(r);
                  return (
                    <tr key={r.key} className="border-b border-border last:border-0">
                      <td className="py-2 px-3 font-medium">{r.firstName} {r.lastName} {r.staff?.isClubAdmin && <Badge className="ml-2">Admin club</Badge>}</td>
                      <td className="py-2 px-3 text-muted">{r.email}</td>
                      <td className="py-2 px-3">{r.member ? <Badge className={r.member.isActive ? 'bg-success text-white' : 'bg-muted text-white'}>{ROLE_LABEL[r.member.role] ?? r.member.role}{!r.member.isActive ? ' (inactivo)' : ''}</Badge> : <span className="text-muted">Sin acceso</span>}</td>
                      <td className="py-2 px-3 text-xs text-muted">{perms.length ? perms.slice(0,4).map((p)=>PERM_LABEL[p] ?? p).join(', ') + (perms.length>4?` +${perms.length-4}`:'') : <span>-</span>}</td>
                      <td className="py-2 px-3">{r.staff ? <Badge>{r.staff.status}</Badge> : <span className="text-muted">-</span>}</td>
                      <td className="py-2 px-3 text-right">{canManage && <Button size="sm" variant="outline" onClick={()=>openEdit(r)}>Editar</Button>}</td>
                    </tr>
                  );
                })}
                {rows.length === 0 && !staffQ.isLoading && <tr><td colSpan={6} className="py-8"><EmptyState title="Sin personal" description="Agrega la primera persona." /></td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
          {!canManage && <div className="text-xs text-muted">Solo owners/admins del tenant pueden editar roles de sistema.</div>}
        </div>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader title="Agregar persona" />
          <div className="space-y-3">
            <div className="space-y-1"><Label>Nombre *</Label><Input value={firstName} onChange={(e)=>{ setFirstName(e.target.value); setAddErrors((p)=>({...p,firstName:''})); }} />{addErrors.firstName && <div className="text-xs text-danger mt-1">{addErrors.firstName}</div>}</div>
            <div className="space-y-1"><Label>Apellido *</Label><Input value={lastName} onChange={(e)=>{ setLastName(e.target.value); setAddErrors((p)=>({...p,lastName:''})); }} />{addErrors.lastName && <div className="text-xs text-danger mt-1">{addErrors.lastName}</div>}</div>
            <div className="space-y-1"><Label>Email *</Label><Input value={email} onChange={(e)=>{ setEmail(e.target.value); setAddErrors((p)=>({...p,email:''})); }} />{addErrors.email && <div className="text-xs text-danger mt-1">{addErrors.email}</div>}</div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isClubAdmin} onChange={(e)=>setIsClubAdmin(e.target.checked)} /> Admin de club (acceso total al club)</label>
            {canManage && <>
              <div className="space-y-1"><Label>Rol en sistema (opcional)</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={role} onChange={(e)=>setRole(e.target.value as any)}>
                  <option value="none">Sin acceso al sistema</option>
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </select>
                {(role === 'owner' || role === 'admin') && <div className="text-xs text-muted">Owner/Admin tienen permisos totales en el tenant y sus clubes.</div>}
                {role === 'member' && <div className="text-xs text-muted">Los miembros tienen permisos según su rol/asignación de staff.</div>}
              </div>
              {role !== 'none' && <div className="space-y-1"><Label>Contraseña (opcional, para login local)</Label><Input type="password" value={password} onChange={(e)=>setPassword(e.target.value)} /></div>}
            </>}
            {createStaff.error && <div className="text-sm text-danger">{(createStaff.error as any)?.data?.error?.message ?? 'Error'}</div>}
            <Button className="w-full" disabled={createStaff.isPending || !firstName || !lastName || !email} onClick={()=>createStaff.mutate()}>
              {createStaff.isPending ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={addRoleOpen} onOpenChange={setAddRoleOpen}>
        <DialogContent>
          <DialogHeader title="Agregar rol" />
          <div className="space-y-3">
            <div className="space-y-1"><Label>Nombre del rol *</Label><Input value={newRoleName} onChange={(e)=>{ setNewRoleName(e.target.value); setRoleFieldErrors((p)=>({...p,name:''})); }} placeholder="DT, Ayudante de campo, Kinesiólogo..." />{roleFieldErrors.name && <div className="text-xs text-danger mt-1">{roleFieldErrors.name}</div>}</div>
            <div className="space-y-1">
              <Label>Copiar desde</Label>
              <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={baseRoleId} onChange={(e)=>{ const id=e.target.value; setBaseRoleId(id); const rr=(rolesQ.data ?? []).find((x:any)=>x.id===id); setNewPerms(rr?.permissions ?? []); }}>
                <option value="">Desde cero</option>
                {(rolesQ.data ?? []).map((r:any)=><option key={r.id} value={r.id}>{r.name} ({r.code})</option>)}
              </select>
            </div>
            <div className="grid gap-1 sm:grid-cols-2 max-h-56 overflow-auto border border-border rounded-sm p-2">
              {Object.entries(PERM_LABEL).map(([code,label]) => (
                <label key={code} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={newPerms.includes(code)} onChange={(e)=>setNewPerms((prev)=> e.target.checked ? [...prev, code] : prev.filter((p)=>p!==code))} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div className="text-[11px] text-muted">El código se genera automáticamente desde el nombre. El rol es del tenant y se asigna por división al personal.</div>
            {roleError && <div className="text-sm text-danger">{roleError}</div>}
            <div className="flex gap-2">
              <Button className="flex-1" disabled={createRole.isPending || !newRoleName.trim()} onClick={()=>createRole.mutate()}>{createRole.isPending ? 'Guardando...' : 'Crear rol'}</Button>
              <Button variant="ghost" onClick={()=>setAddRoleOpen(false)}>Cancelar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={(o)=>{ if(!o) setAssignOpen(false); }}>
        <DialogContent>
          <DialogHeader title="Asignar rol a división" />
          <div className="space-y-3">
            <div className="space-y-1"><Label>División</Label>
              <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={assignDiv} onChange={(e)=>setAssignDiv(e.target.value)}>
                <option value="">Selecciona...</option>
                {divisions.map((d:any)=><option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Rol</Label>
              <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={assignRole} onChange={(e)=>setAssignRole(e.target.value)}>
                <option value="">Selecciona...</option>
                {(rolesQ.data ?? []).map((r:any)=><option key={r.id} value={r.id}>{r.name} ({r.code})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label>Desde</Label><Input type="date" value={assignDate} onChange={(e)=>setAssignDate(e.target.value)} /></div>
              <div className="space-y-1"><Label>Head</Label><label className="flex h-11 items-center gap-2 text-sm"><input type="checkbox" checked={assignHead} onChange={(e)=>setAssignHead(e.target.checked)} /> Sí</label></div>
            </div>
            {assignError && <div className="text-sm text-danger">{assignError}</div>}
            <div className="flex gap-2">
              <Button className="flex-1" disabled={addAssignment.isPending || !assignDiv || !assignRole} onClick={()=>addAssignment.mutate()}>{addAssignment.isPending ? 'Guardando...' : 'Asignar'}</Button>
              <Button variant="ghost" onClick={()=>setAssignOpen(false)}>Cancelar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!edit} onOpenChange={(o)=>{ if(!o) setEdit(null); }}>
        <DialogContent>
          <DialogHeader title="Editar persona" />
          <div className="space-y-3">
            <div className="space-y-1"><Label>Nombre</Label><Input value={firstName} onChange={(e)=>setFirstName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Apellido</Label><Input value={lastName} onChange={(e)=>setLastName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Email</Label><Input value={email} onChange={(e)=>setEmail(e.target.value)} /></div>
            {canManage && <>
              <div className="space-y-1"><Label>Rol en sistema</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={role} onChange={(e)=>setRole(e.target.value as any)}>
                  <option value="none">Sin acceso al sistema</option>
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </select>
                {(role === 'owner' || role === 'admin') && <div className="text-xs text-muted">Owner/Admin tienen permisos totales en el tenant y sus clubes.</div>}
                {role === 'member' && <div className="text-xs text-muted">Los miembros tienen permisos según su rol/asignación de staff.</div>}
              </div>
              {role !== 'none' && !edit?.member && <div className="space-y-1"><Label>Contraseña (opcional)</Label><Input type="password" value={password} onChange={(e)=>setPassword(e.target.value)} /></div>}
              {edit?.member && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={memberActive} onChange={(e)=>setMemberActive(e.target.checked)} /> Acceso activo</label>}
            </>}
            {edit?.staff && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isClubAdmin} onChange={(e)=>setIsClubAdmin(e.target.checked)} /> Admin de club (acceso total al club)</label>}
            {edit?.staff && canManage && <div className="space-y-2 border-t border-border pt-3">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-sm">Roles / divisiones</div>
                <Button size="sm" variant="outline" onClick={()=>{ setAssignError(null); setAssignDiv(divisions[0]?.id ?? ''); setAssignRole(rolesQ.data?.[0]?.id ?? ''); setAssignDate(new Date().toISOString().slice(0,10)); setAssignHead(false); setAssignOpen(true); }}>Asignar rol</Button>
              </div>
              <div className="space-y-1">
                {(edit.staff.assignments ?? []).length === 0 && <div className="text-xs text-muted">Sin roles asignados a divisiones.</div>}
                {(edit.staff.assignments ?? []).map((a: any) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0">{roleName(a.staffRoleId)} <span className="text-muted">· {divName(a.divisionId)}</span>{a.isHead && <Badge className="ml-1">Head</Badge>}</span>
                    <span className="text-muted">{a.startsOn}{a.endsOn ? ` → ${a.endsOn}` : ' (sin fin)'}</span>
                  </div>
                ))}
              </div>
            </div>}
            {saveEdit.error && <div className="text-sm text-danger">{(saveEdit.error as any)?.data?.error?.message ?? 'Error'}</div>}
            <Button className="w-full" disabled={saveEdit.isPending || !firstName || !lastName || !email} onClick={()=>saveEdit.mutate()}>
              {saveEdit.isPending ? 'Guardando...' : 'Guardar cambios'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}






