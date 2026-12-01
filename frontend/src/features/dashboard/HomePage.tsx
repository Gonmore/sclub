import { Card, CardContent } from '@/components/ui/card';
import { useAuthStore } from '@/stores/auth.store';

export function HomePage() {
  const user = useAuthStore((s) => s.user);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-display font-semibold text-secondary">Inicio</h1>
        <p className="text-sm text-muted">Bienvenido, {user?.fullName || 'usuario'}.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card><CardContent className="p-5"><div className="text-sm text-muted">Estado</div><div className="text-2xl font-display mt-1">Fase 1</div><div className="text-sm text-muted mt-2">Fundaciones, Auth y Platform Admin.</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-sm text-muted">Rol</div><div className="text-2xl font-display mt-1">{user?.isPlatformAdmin ? 'Platform Admin' : 'Usuario'}</div></CardContent></Card>
      </div>
    </div>
  );
}
