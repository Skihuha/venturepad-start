import { create } from "zustand";
import type { User } from "@/types/api";

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  // False the moment a session is found until the backend's /auth/me call
  // confirms the real DB role. user.role before that point is only a guess
  // from Supabase's (possibly stale) JWT metadata — ProtectedRoute uses this
  // flag to avoid bouncing a user based on that guess (e.g. an admin promoted
  // via PATCH /admin/users/{id}/role, whose JWT metadata still says
  // "founder", briefly rendering with the wrong role on every page load).
  roleConfirmed: boolean;
  setUser: (user: User | null, token?: string | null, roleConfirmed?: boolean) => void;
  setLoading: (loading: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,
  roleConfirmed: false,
  setUser: (user, token = null, roleConfirmed = false) =>
    set({ user, token, isAuthenticated: !!user, isLoading: false, roleConfirmed }),
  setLoading: (isLoading) => set({ isLoading }),
  logout: () =>
    set({ user: null, token: null, isAuthenticated: false, isLoading: false, roleConfirmed: false }),
}));
