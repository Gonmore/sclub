import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Building2, Home, LogOut, Menu, UserCog, ClipboardList, Trophy, Package, BarChart3, CalendarCheck, Wallet, Layers, Activity } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth.store';
import { authApi } from '@/api/endpoints/auth';
import { ContextBar } from '@/components/layout/ContextBar';
import { useClubTheme } from '@/hooks/useClubTheme';
import { useMeContext } from '@/hooks/usePermissions';
import { useCtxStore } from '@/stores/context.store';

export function AppShell() {
  useClubTheme();
  const me = useMeContext();
  const tenantId = useCtxStore((s) => s.tenantId);
  const clubId = useCtxStore((s) => s.clubId);
  const divisionId = useCtxStore((s) => s.divisionId);
  const setCtx = useCtxStore((s) => s.set);
  const resetCtx = useCtxStore((s) => s.reset);
  const user = useAuthStore((s) => s.user);
  const clear = useAuthStore((s) => s.clear);
  const tenants = me.data?.tenants ?? [];
  const tenant = tenants.find((t) => t.id === tenantId) ?? tenants[0];
  const clubs = tenant?.clubs ?? [];
  const club = clubs.find((c) => c.id === clubId) ?? clubs[0];

  useEffect(() => {
    if (me.isLoading || !tenants.length) return;
    const patch: Partial<{ tenantId: string | null; clubId: string | null; divisionId: string | null }> = {};
    if (!tenant || tenant.id !== tenantId) patch.tenantId = tenant?.id ?? null;
    if (!club || club.id !== clubId) patch.clubId = club?.id ?? null;
    if (club && divisionId && !club.divisions.some((d) => d.id === divisionId)) patch.divisionId = null;
    if (Object.keys(patch).length) setCtx(patch);
  }, [me.isLoading, tenants, tenant?.id, club?.id, tenantId, clubId, divisionId, setCtx]);

  const isTenantAdmin = tenant?.role === 'owner' || tenant?.role === 'admin' || !!user?.isPlatformAdmin;
  const isClubAdmin = isTenantAdmin || !!club?.isClubAdmin;
  const can = (p: string) => isClubAdmin || !!club?.clubPerms?.includes(p) || !!club?.clubPerms?.includes('*');
  const canAny = (...ps: string[]) => isClubAdmin || ps.some((p) => can(p));
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  async function logout() {
    await authApi.logout().catch(() => {});
    clear();
    resetCtx();
    nav('/login');
  }

  const showHealth = !!club?.modules.includes('history') && canAny('history.read', 'medical.read', 'physical.read', 'physical.write', 'medical.write');
  const contextReady = !me.isLoading;
  const contextMissing = contextReady && !club && !user?.isPlatformAdmin;
  const showBase = !contextReady || contextMissing;
  const baseNav = [
    { to: '/', label: 'Inicio', icon: Home, show: true },
    { to: '/clubs', label: 'Clubes', icon: Building2, show: showBase || canAny('club.manage', 'staff.read') || isTenantAdmin },
    { to: '/divisions', label: 'Divisiones', icon: Layers, show: showBase || canAny('club.manage') || isTenantAdmin },
    { to: '/staff', label: 'Personal', icon: UserCog, show: showBase || canAny('staff.read', 'staff.write') || isTenantAdmin },
    { to: '/roster', label: 'Plantilla', icon: ClipboardList, show: showBase || canAny('roster.read', 'roster.write') },
    { to: '/competitions', label: 'Competencias', icon: Trophy, show: showBase || canAny('competition.read', 'competition.write', 'match.events.write') },
    { to: '/inventory', label: 'Inventario', icon: Package, show: showBase || canAny('inventory.read', 'inventory.write') },
    { to: '/reports', label: 'Reportes', icon: BarChart3, show: showBase || canAny('reports.read') },
    { to: '/attendance', label: 'Asistencia', icon: CalendarCheck, show: showBase || (!!club?.modules.includes('attendance') && canAny('attendance.read', 'attendance.manage')) },
    { to: '/finance', label: 'Finanzas', icon: Wallet, show: showBase || (!!club?.modules.includes('finance') && canAny('finance.read', 'finance.write')) },
    { to: '/health-progress', label: 'Salud y Progreso', icon: Activity, show: showBase || showHealth },
    { to: '/platform/tenants', label: 'Tenants', icon: Building2, show: !!user?.isPlatformAdmin },
  ].filter((i) => i.show);
  const navItems = user?.isPlatformAdmin && !tenants.length
    ? [
        { to: '/', label: 'Inicio', icon: Home, show: true },
        { to: '/platform/tenants', label: 'Tenants', icon: Building2, show: true },
      ].filter((i) => i.show)
    : baseNav;

  return (
    <div className="min-h-screen bg-background text-text lg:grid lg:grid-cols-[260px_1fr]">
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-secondary text-secondary-foreground transform transition-transform lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-16 flex items-center px-5 border-b border-white/10">
          <Link to="/" className="flex items-center gap-2">{club?.logoUrl ? <img src={club.logoUrl} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="font-display text-2xl tracking-wide">SClub</span>}</Link>
        </div>
        <nav className="p-3 space-y-1">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-sm text-sm ${isActive ? 'bg-primary text-primary-foreground' : 'text-secondary-foreground/80 hover:bg-white/10'}`}>
              <item.icon className="h-4 w-4" /> {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="absolute bottom-0 left-0 right-0 p-3 border-t border-white/10">
          <div className="px-3 py-2 text-xs text-secondary-foreground/60 truncate">{user?.fullName}</div>
          <button onClick={logout} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-sm text-sm text-secondary-foreground/80 hover:bg-white/10">
            <LogOut className="h-4 w-4" /> Cerrar sesión
          </button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 bg-black/30 z-30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0">
        <header className="bg-white border-b border-border sticky top-0 z-20">
          <div className="h-16 flex items-center justify-between px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></Button>
              {club?.logoUrl ? <img src={club.logoUrl} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="font-display text-xl text-secondary lg:hidden">SClub</span>}
            </div>
            <div className="text-sm text-muted truncate">{user?.email}</div>
          </div>
          <div className="px-4 lg:px-6 pb-3"><ContextBar /></div>
        </header>
        <main className="p-4 lg:p-6 pb-24 lg:pb-6"><Outlet /></main>
      </div>
    </div>
  );
}
