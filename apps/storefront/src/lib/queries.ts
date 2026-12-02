"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { del, get, patch, post } from "./client-api";
import { useAuthStore, useCartStore } from "./stores";
import type { Address, AuthResult, CartView, Paged, OrderView, RewardsSummary } from "./types";

const HAD_SESSION = "jacks-had-session";
export const markSession = (on: boolean) => {
  try {
    if (on) localStorage.setItem(HAD_SESSION, "1");
    else localStorage.removeItem(HAD_SESSION);
  } catch {
    /* private mode */
  }
};
export const hadSession = () => {
  try {
    return localStorage.getItem(HAD_SESSION) === "1";
  } catch {
    return false;
  }
};

// ------------------------------------------------------------------ cart (server is the source of truth; Zustand holds the token + drawer)
export function useCartKey() {
  const userId = useAuthStore((s) => s.user?.id);
  return ["cart", userId ?? "guest"] as const;
}

export function useCart() {
  const status = useAuthStore((s) => s.status);
  const key = useCartKey();
  return useQuery({ queryKey: key, queryFn: () => get<CartView>("/cart"), enabled: status !== "loading", staleTime: 15_000 });
}

export function useCartActions() {
  const qc = useQueryClient();
  const key = useCartKey();
  const openDrawer = useCartStore((s) => s.openDrawer);
  const setCart = (c: CartView) => {
    qc.setQueryData(key, c);
  };
  return {
    add: useMutation({
      mutationFn: (v: { variantId: string; quantity: number; openDrawer?: boolean }) => post<CartView>("/cart/items", { variantId: v.variantId, quantity: v.quantity }),
      onSuccess: (c, v) => {
        setCart(c);
        if (v.openDrawer !== false) openDrawer();
      },
    }),
    setQuantity: useMutation({
      mutationFn: (v: { variantId: string; quantity: number }) => patch<CartView>(`/cart/items/${v.variantId}`, { quantity: v.quantity }),
      onSuccess: setCart,
    }),
    remove: useMutation({ mutationFn: (variantId: string) => del<CartView>(`/cart/items/${variantId}`), onSuccess: setCart }),
    clear: useMutation({ mutationFn: () => del<CartView>("/cart"), onSuccess: setCart }),
    refresh: () => qc.invalidateQueries({ queryKey: ["cart"] }),
  };
}

// ------------------------------------------------------------------ session
/** Fold a guest cart into the account cart right after signing in. */
export async function mergeGuestCart() {
  const { cartToken, setCartToken } = useCartStore.getState();
  if (!cartToken) return;
  try {
    await post<CartView>("/cart/merge", { cartToken });
  } catch {
    /* an expired guest cart is simply dropped */
  } finally {
    setCartToken(null);
  }
}

export function useSessionActions() {
  const qc = useQueryClient();
  const { setSession, clear } = useAuthStore.getState();
  const after = async (r: AuthResult) => {
    setSession(r.user, r.accessToken);
    markSession(true);
    await mergeGuestCart();
    await qc.invalidateQueries();
    return r.user;
  };
  return {
    login: (email: string, password: string) => post<AuthResult>("/auth/login", { email, password }, { skipAuth: true }).then(after),
    register: (data: { email: string; password: string; firstName: string; lastName: string; phone?: string; preferredLocale?: string }) =>
      post<AuthResult>("/auth/register", data, { skipAuth: true }).then(after),
    logout: async () => {
      try {
        await post("/auth/logout", {});
      } finally {
        clear();
        markSession(false);
        qc.removeQueries();
      }
    },
  };
}

// ------------------------------------------------------------------ account data
export function useRewards() {
  const status = useAuthStore((s) => s.status);
  return useQuery({ queryKey: ["rewards", "me"], queryFn: () => get<RewardsSummary>("/rewards/me"), enabled: status === "authed", staleTime: 30_000 });
}

export function useRewardsHistory(page: number) {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ["rewards", "history", page],
    queryFn: () => get<Paged<{ id: string; type: "EARN" | "REDEEM" | "ADJUSTMENT" | "EXPIRE" | "REVERSAL"; points: number; balanceAfter: number; description: string | null; createdAt: string; orderNumber: string | null }>>(`/rewards/me/history?page=${page}&pageSize=10`),
    enabled: status === "authed",
  });
}

export function useMyOrders(page: number, pageSize = 10) {
  const status = useAuthStore((s) => s.status);
  return useQuery({ queryKey: ["orders", "mine", page, pageSize], queryFn: () => get<Paged<OrderView>>(`/orders?page=${page}&pageSize=${pageSize}`), enabled: status === "authed" });
}

export function useAddresses() {
  const status = useAuthStore((s) => s.status);
  return useQuery({ queryKey: ["addresses"], queryFn: () => get<Address[]>("/users/me/addresses"), enabled: status === "authed" });
}

// ------------------------------------------------------------------ public config (municipalities + fees, payment methods, rewards rules)
export function useConfig() {
  return useQuery({ queryKey: ["config"], queryFn: () => get<import("./types").AppConfig>("/config"), staleTime: 5 * 60_000 });
}
