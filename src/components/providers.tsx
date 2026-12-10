"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
import { useIsDark } from "@/components/theme-toggle";

export function Providers({ children }: { children: React.ReactNode }) {
  const dark = useIsDark();
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster richColors position="top-right" theme={dark ? "dark" : "light"} />
    </QueryClientProvider>
  );
}
