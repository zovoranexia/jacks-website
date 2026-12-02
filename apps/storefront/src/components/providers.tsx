"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { refreshSession } from "@/lib/client-api";
import { hadSession, mergeGuestCart } from "@/lib/queries";
import { useAuthStore } from "@/lib/stores";
import { Toaster } from "./toaster";

/** Restores a signed-in session (from the httpOnly refresh cookie) once, on first load. */
function SessionBootstrap() {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!hadSession()) {
        useAuthStore.getState().clear(); // definitely a guest: don't spend a request
        return;
      }
      const ok = await refreshSession();
      if (ok && !cancelled) await mergeGuestCart();
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <SessionBootstrap />
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
