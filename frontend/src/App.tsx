import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { useAuthStore } from './stores/auth.store';
import { authApi } from './api/endpoints/auth';

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function SessionBootstrap() {
  useEffect(() => {
    const s = useAuthStore.getState();
    if (s.accessToken) return;
    (async () => {
      try {
        const r = await authApi.refresh();
        useAuthStore.getState().setAccessToken(r.accessToken);
        const me = await authApi.me();
        useAuthStore.getState().setUser(me.user);
      } catch { /* sin sesión */ }
    })();
  }, []);
  return null;
}

export function App() {
  return (
    <QueryClientProvider client={qc}>
      <SessionBootstrap />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}