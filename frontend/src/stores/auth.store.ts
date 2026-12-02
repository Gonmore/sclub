import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type User = { id: string; email: string; fullName: string; isPlatformAdmin: boolean; mustChangePassword: boolean; isActive: boolean; avatarUrl?: string | null };

type AuthState = {
  accessToken: string | null;
  user: User | null;
  setAccessToken: (token: string | null) => void;
  setUser: (user: User | null) => void;
  clear: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      user: null,
      setAccessToken: (accessToken) => set({ accessToken }),
      setUser: (user) => set({ user }),
      clear: () => set({ accessToken: null, user: null }),
    }),
    { name: 'sclub-auth', storage: createJSONStorage(() => sessionStorage), partialize: (s) => ({ accessToken: s.accessToken, user: s.user }) },
  ),
);