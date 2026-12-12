import { QueryClient } from "@tanstack/react-query";
import { persistQueryClient } from "@tanstack/query-persist-client-core";
import { supabase } from "@/integrations/supabase/client";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Do not auto-refetch when the window gains focus – the app will only
      // refetch when explicitly needed or when reconnecting online.
      refetchOnWindowFocus: false,
      // Refetch when the connection is re-established after being offline.
      refetchOnReconnect: true,
      // Retry a failed request up to 2 times before giving up.
      retry: 2,
      // Keep successful data in the cache for 30 minutes; after that it is
      // considered stale and will be refetched on the next focus or reconnect.
      cacheTime: 30 * 60 * 1000,
      // After 5 minutes the data is considered stale but will still be served
      // from cache while a background refetch occurs.
      staleTime: 5 * 60 * 1000,
      // Placeholder data while the query is loading – helps avoid layout shift.
      // We set it to false so the UI can show its own skeleton.
      placeholderData: false,
      // Enable refetch on mount only if the query is stale (cacheTime elapsed).
      refetchOnMount: "ifStale",
    },
    mutations: {
      retry: 2,
    },
  },
});

// Determine if we are in a browser environment so we can persist query state
// to localStorage. If not (e.g., SSR), use a no‑op persister so the build
// does not warn about unintended runtime effects.
let persisted;
if (typeof window !== "undefined" && window.localStorage) {
  persisted = persistQueryClient({
    queryClient,
    key: "tanstack-query-cache",
    storage: window.localStorage,
  });
} else {
  // No‑op persister used when localStorage is not available (SSR / test).
  persisted = { persist: () => {}, replay: () => {} };
}

// Export the client so it can be used by the root component and other modules.
export { queryClient as queryClient, persisted };

// Helper to refetch all queries when the network comes back online.
export async function refetchAllOnOnline() {
  await queryClient.refetchQueries();
}