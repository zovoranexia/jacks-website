"use client";

import { ApiError } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/data";

/** Error state with a retry button for a failed query. */
export function QueryError({ error, onRetry, title = "Couldn't load this" }: { error: unknown; onRetry: () => void; title?: string }) {
  const message = error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
  return (
    <div className="p-4">
      <Alert kind="error" title={title}>
        <p>{message}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>Retry</Button>
      </Alert>
    </div>
  );
}

/** The message to show inline for a failed mutation. */
export const errorMessage = (e: unknown, fallback = "Something went wrong") => (e instanceof ApiError ? e.message : fallback);
