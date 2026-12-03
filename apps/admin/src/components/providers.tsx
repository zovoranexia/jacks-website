"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { hadSession, refreshSession } from "@/lib/client-api";
import { useAuth } from "@/lib/stores";
import { Toaster } from "./toaster";

/** Restore a staff session from the Backoffice's refresh cookie, once, on first load. */
function SessionBootstrap() {
  useEffect(() => {
    if (!hadSession()) useAuth.getState().clear();
    else void refreshSession();
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 10_000 } } }));
  return (
    <QueryClientProvider client={client}>
      <SessionBootstrap />
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
