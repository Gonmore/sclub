import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { useAuthStore } from './stores/auth.store';
import { authApi } from './api/endpoints/auth';

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function useSessionBootstrap() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const s = useAuthStore.getState();
    if (s.accessToken) { setReady(true); return; }
    (async () => {
      try {
        const r = await authApi.refresh();
        useAuthStore.getState().setAccessToken(r.accessToken);
        const me = await authApi.me();
        useAuthStore.getState().setUser(me.user);
      } catch { /* sin sesión */ }
      finally { setReady(true); }
    })();
  }, []);
  return ready;
}

function Shell() {
  const ready = useSessionBootstrap();
  if (!ready) return <div className="min-h-screen flex items-center justify-center text-muted">Cargando...</div>;
  return <RouterProvider router={router} />;
}

export function App() {
  return (
    <QueryClientProvider client={qc}>
      <Shell />
    </QueryClientProvider>
  );
}