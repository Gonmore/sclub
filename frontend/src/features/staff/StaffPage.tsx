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

  const invalidate = () => { qc.invalidateQueries({ queryKey: ['staff', clubId] }); qc.invalidateQueries({ queryKey: ['members', tenantId] }); qc.invalidateQueries({ queryKey: ['me-context'] }); };

  const createStaff = useMutation({
    mutationFn: async () => {
      const staff = await staffApi.create(clubId!, { firstName, lastName, email, isClubAdmin, assignments: [] });
      if (canManage && tenantId && role !== 'none') await membersApi.add(tenantId, { email, fullName: `${firstName} ${lastName}`.trim(), role, password: password || undefined });
      return staff;
    },
    onSuccess: () => { setAddOpen(false); setFirstName(''); setLastName(''); setEmail(''); setRole('none'); setPassword(''); setIsClubAdmin(false); invalidate(); },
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
      if (canManage && tenantId && roleId) {
        const rr = (rolesQ.data ?? []).find((x:any)=>x.id===roleId);
        if (rr) await staffApi.updateRole(tenantId, roleId, { permissions: permDraft });
      }
    },
    onSuccess: () => { setEdit(null); setPassword(''); invalidate(); qc.invalidateQueries({ queryKey: ['staff-roles', tenantId] }); },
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
      <PageHeader title="Personal" description="Personal del club y acceso al sistema (roles y permisos)" action={clubId ? <Button onClick={()=>{ setFirstName(''); setLastName(''); setEmail(''); setRole('none'); setPassword(''); setAddOpen(true); }}>Agregar persona</Button> : undefined} />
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
            <div className="space-y-1"><Label>Nombre</Label><Input value={firstName} onChange={(e)=>setFirstName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Apellido</Label><Input value={lastName} onChange={(e)=>setLastName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Email</Label><Input value={email} onChange={(e)=>setEmail(e.target.value)} /></div>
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
            {canManage && roleId && <div className="space-y-2 border-t border-border pt-3">
              <div className="font-semibold text-sm">Permisos de rol (staff)</div>
              <div className="space-y-1">
                <Label>Rol</Label>
                <select className="h-11 w-full rounded-sm border border-border bg-white px-2" value={roleId} onChange={(e)=>{ const id=e.target.value; setRoleId(id); const rr=(rolesQ.data ?? []).find((x:any)=>x.id===id); setPermDraft(rr?.permissions ?? []); }}>
                  {(rolesQ.data ?? []).map((r:any)=><option key={r.id} value={r.id}>{r.name} ({r.code})</option>)}
                </select>
              </div>
              <div className="grid gap-1 sm:grid-cols-2 max-h-48 overflow-auto border border-border rounded-sm p-2">
                {Object.entries(PERM_LABEL).map(([code,label]) => (
                  <label key={code} className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={permDraft.includes(code)} onChange={(e)=>setPermDraft((prev)=> e.target.checked ? [...prev, code] : prev.filter((p)=>p!==code))} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <div className="text-[11px] text-muted">Se actualiza el rol seleccionado (aplica a todos los que lo usan).</div>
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
