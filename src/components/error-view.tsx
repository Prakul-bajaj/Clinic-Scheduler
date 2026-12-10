"use client";

import { Button } from "@/components/ui/button";

export function ErrorView({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-8 text-center">
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        We could not load this page. {error.digest ? `Reference: ${error.digest}` : ""}
      </p>
      <Button className="mt-5" onClick={reset}>Try again</Button>
    </div>
  );
}
