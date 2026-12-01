import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authApi } from '@/api/endpoints/auth';
import { useAuthStore } from '@/stores/auth.store';

export function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      await authApi.changePassword({ currentPassword: currentPassword || undefined, newPassword });
      if (user) setUser({ ...user, mustChangePassword: false });
      nav('/', { replace: true });
    } catch (err: any) {
      setError(err?.data?.error?.message || err.message);
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md"><CardContent className="p-6">
        <h1 className="text-xl font-semibold mb-4">Cambiar contraseña</h1>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1"><Label>Contraseña actual</Label><Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></div>
          <div className="space-y-1"><Label>Nueva contraseña</Label><Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /></div>
          {error && <div className="text-sm text-danger">{error}</div>}
          <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Guardando...' : 'Guardar'}</Button>
        </form>
      </CardContent></Card>
    </div>
  );
}
