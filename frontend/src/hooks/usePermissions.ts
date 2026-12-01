import { useQuery } from '@tanstack/react-query';
import { meApi, type MeContextClub } from '@/api/endpoints/me';

export function useMeContext() {
  return useQuery({ queryKey: ['me-context'], queryFn: () => meApi.context() });
}

export function useClubPerms(clubId: string | null) {
  const q = useMeContext();
  const club: MeContextClub | undefined = q.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId);
  const perms = new Set<string>(club?.clubPerms ?? []);
  return {
    perms,
    isClubAdmin: !!club?.isClubAdmin,
    can: (p: string) => !!club?.isClubAdmin || perms.has(p),
    loading: q.isLoading,
  };
}

export function useModuleEnabled(clubId: string | null, code: string) {
  const q = useMeContext();
  const club = q.data?.tenants.flatMap((t) => t.clubs).find((c) => c.id === clubId);
  return { enabled: !!club?.modules.includes(code), loading: q.isLoading };
}