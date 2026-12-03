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
          <button type="button" onClick={() => { window.location.href = authApi.googleStartUrl(returnTo); }}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-sm border border-border bg-white font-medium text-slate-700 hover:bg-slate-50">
          <svg className="h-5 w-5" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6.05C43.98 38.42 46.98 31.91 46.98 24.55z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6.05c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          Continuar con Google
        </button>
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
