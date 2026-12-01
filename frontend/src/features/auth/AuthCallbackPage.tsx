import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '@/api/endpoints/auth';
import { useAuthStore } from '@/stores/auth.store';

export function AuthCallbackPage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const setAccessToken = useAuthStore((s) => s.setAccessToken);
  const setUser = useAuthStore((s) => s.setUser);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const status = sp.get('status');
    const code = sp.get('code');
    const returnTo = sp.get('returnTo') || '/';
    if (status !== 'ok') { setError(code || 'OAUTH_ERROR'); return; }
    (async () => {
      try {
        const token = await authApi.refresh();
        setAccessToken(token.accessToken);
        const me = await authApi.me();
        setUser(me.user);
        nav(returnTo, { replace: true });
      } catch {
        setError('SESSION_ERROR');
      }
    })();
  }, []);

  if (error) {
    return <div className="min-h-screen flex items-center justify-center p-4"><div className="text-center"><h1 className="text-xl font-semibold mb-2">No se pudo iniciar sesión</h1><p className="text-muted mb-4">{error}</p><a className="text-primary underline" href="/login">Volver al login</a></div></div>;
  }
  return <div className="min-h-screen flex items-center justify-center"><div className="text-muted">Iniciando sesión...</div></div>;
}
