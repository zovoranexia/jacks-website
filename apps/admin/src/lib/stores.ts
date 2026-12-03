"use client";

import { create } from "zustand";

export interface StaffUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "SUPER_ADMIN" | "STORE_MANAGER" | "FINANCE_STAFF" | "FULFILLMENT_STAFF" | "CUSTOMER";
}

interface AuthState {
  user: StaffUser | null;
  /** Access token lives in memory only; the refresh token is an httpOnly cookie. */
  accessToken: string | null;
  status: "loading" | "authed" | "guest";
  setSession: (user: StaffUser, accessToken: string) => void;
  clear: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  status: "loading",
  setSession: (user, accessToken) => set({ user, accessToken, status: "authed" }),
  clear: () => set({ user: null, accessToken: null, status: "guest" }),
}));

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  message: string;
}
interface ToastState {
  toasts: Toast[];
  push: (kind: Toast["kind"], message: string) => void;
  dismiss: (id: number) => void;
}
let nextId = 0;
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (kind, message) => {
    const id = ++nextId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === "error" ? 8000 : 4500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  success: (m: string) => useToasts.getState().push("success", m),
  error: (m: string) => useToasts.getState().push("error", m),
  info: (m: string) => useToasts.getState().push("info", m),
};
