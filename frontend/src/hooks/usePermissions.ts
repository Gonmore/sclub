import { useQuery } from '@tanstack/react-query';
import { meApi, type MeContextClub } from '@/api/endpoints/me';
import { useAuthStore } from '@/stores/auth.store';

export function useMeContext() {
  return useQuery({ queryKey: ['me-context'], queryFn: () => meApi.context() });
}

export function useClubPerms(clubId: string | null) {
  const q = useMeContext();
  const user = useAuthStore((s) => s.user);
  const tenant = q.data?.tenants.find((t) => t.clubs.some((c) => c.id === clubId));
  const club: MeContextClub | undefined = tenant?.clubs.find((c) => c.id === clubId);
  const perms = new Set<string>(club?.clubPerms ?? []);
  const isTenantAdmin = tenant?.role === 'owner' || tenant?.role === 'admin' || !!user?.isPlatformAdmin;
  const isClubAdmin = !!club?.isClubAdmin || isTenantAdmin;
  return {
    perms,
    isClubAdmin,
    isTenantAdmin,
    can: (p: string) => isClubAdmin || perms.has(p) || perms.has('*'),
    loading: q.isLoading,
  };
}

export function useModuleEnabled(clubId: string | null, code: string) {
  const q = useMeContext();
  const club = q.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId);
  return { enabled: !!club?.modules.includes(code), loading: q.isLoading };
}