import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type CtxState = {
  tenantId: string | null;
  clubId: string | null;
  branch: string | null;
  divisionId: string | null;
  seasonId: string | null;
  set: (p: Partial<Omit<CtxState, 'set'>>) => void;
  reset: () => void;
};

export const useCtxStore = create<CtxState>()(
  persist(
    (set) => ({
      tenantId: null,
      clubId: null,
      branch: null,
      divisionId: null,
      seasonId: null,
      set: (p) => set(p),
      reset: () => set({ tenantId: null, clubId: null, branch: null, divisionId: null, seasonId: null }),
    }),
    { name: 'sclub-context' },
  ),
);