"use client";

import React, { useState, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { CenterPopup } from "@/components/feedback/CenterPopup";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5, // 5 min - data considered fresh
            gcTime: 1000 * 60 * 15, // 15 min - keep in memory cache
            retry: 1,
            retryDelay: 500,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster position="top-right" richColors />
      {/* Success/failure pop-up: at the root, so it survives page changes. */}
      <CenterPopup />
    </QueryClientProvider>
  );
}
