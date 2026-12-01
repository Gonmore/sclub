import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/auth.store';

export function RequireAuth() {
  const token = useAuthStore((s) => s.accessToken);
  const loc = useLocation();
  if (!token) return <Navigate to={`/login?returnTo=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <Outlet />;
}

export function RequirePlatformAdmin() {
  const user = useAuthStore((s) => s.user);
  if (!user?.isPlatformAdmin) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function RequirePermission({ perm, children }: { perm: string; children: React.ReactNode }) {
  return <>{children}</>;
}

export function RequireModule({ code, children }: { code: string; children: React.ReactNode }) {
  return <>{children}</>;
}