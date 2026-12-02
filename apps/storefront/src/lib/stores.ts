"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthUser } from "./types";

// ------------------------------------------------------------------ auth (access token lives in memory only)
interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  /** loading = still trying to restore a session from the refresh cookie */
  status: "loading" | "authed" | "guest";
  setSession: (user: AuthUser, accessToken: string) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  status: "loading",
  setSession: (user, accessToken) => set({ user, accessToken, status: "authed" }),
  clear: () => set({ user: null, accessToken: null, status: "guest" }),
}));

// ------------------------------------------------------------------ cart UI state (+ guest cart token)
interface CartUiState {
  /** opaque guest-cart token returned by the API (only used while signed out) */
  cartToken: string | null;
  drawerOpen: boolean;
  setCartToken: (t: string | null) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
}

export const useCartStore = create<CartUiState>()(
  persist(
    (set) => ({
      cartToken: null,
      drawerOpen: false,
      setCartToken: (cartToken) => set({ cartToken }),
      openDrawer: () => set({ drawerOpen: true }),
      closeDrawer: () => set({ drawerOpen: false }),
    }),
    { name: "jacks-cart", partialize: (s) => ({ cartToken: s.cartToken }) },
  ),
);

// ------------------------------------------------------------------ guest order access tokens
interface OrderTokenState {
  tokens: Record<string, string>;
  remember: (orderNumber: string, token: string) => void;
}

/** Guests have no account, so checkout returns a signed token per order; we keep the latest 20 in this browser. */
export const useOrderTokens = create<OrderTokenState>()(
  persist(
    (set) => ({
      tokens: {},
      remember: (orderNumber, token) =>
        set((s) => {
          const entries = Object.entries({ ...s.tokens, [orderNumber]: token });
          return { tokens: Object.fromEntries(entries.slice(-20)) };
        }),
    }),
    { name: "jacks-order-tokens" },
  ),
);

// ------------------------------------------------------------------ toasts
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
let toastId = 0;
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (kind, message) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 5000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
