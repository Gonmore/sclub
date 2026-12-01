import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { authApi } from '@/api/endpoints/auth';
import { useAuthStore } from '@/stores/auth.store';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showLocal, setShowLocal] = useState(false);
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const returnTo = sp.get('returnTo') || '/';
  const setAccessToken = useAuthStore((s) => s.setAccessToken);
  const setUser = useAuthStore((s) => s.setUser);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const res = await authApi.login({ email, password });
      setAccessToken(res.accessToken);
      setUser(res.user);
      nav(returnTo, { replace: true });
    } catch (err: any) {
      setError(err?.data?.error?.message || err.message || 'Error de inicio de sesión');
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 space-y-5">
          <div className="text-center">
            <div className="font-display text-4xl text-primary tracking-wide">SClub</div>
            <p className="text-sm text-muted mt-1">Gestión integral de clubes deportivos</p>
          </div>
          <a href={authApi.googleStartUrl(returnTo)} className="flex h-11 items-center justify-center rounded-sm bg-primary text-white font-medium hover:bg-primary-hover">Continuar con Google</a>
          <button type="button" className="w-full text-sm text-muted hover:text-text" onClick={() => setShowLocal((v) => !v)}>
            {showLocal ? 'Ocultar acceso con contraseña' : 'Usar email y contraseña'}
          </button>
          {showLocal && (
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-1"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              <div className="space-y-1"><Label>Contraseña</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
              {error && <div className="text-sm text-danger">{error}</div>}
              <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Ingresando...' : 'Ingresar'}</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
