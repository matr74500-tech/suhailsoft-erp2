import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { ServiceType } from "@/lib/service-orders";
import { useAuth } from "@/lib/use-auth";
import {
  isBrowserOffline,
  readUserLocalCache,
  writeUserLocalCache,
} from "@/lib/offline/page-cache";

const CACHE_KEY = "service-types";

export function useServiceTypes() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [types, setTypes] = useState<ServiceType[]>(
    () => readUserLocalCache<ServiceType[]>(userId, CACHE_KEY) ?? [],
  );
  const [error, setError] = useState(false);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      const cached = readUserLocalCache<ServiceType[]>(userId, CACHE_KEY);
      if (cached) setTypes(cached);
      if (isBrowserOffline()) {
        setError(false);
        return;
      }
      try {
        const request = supabase.from("service_types").select("*").order("name");
        const result = await (signal ? request.abortSignal(signal) : request);
        if (signal?.aborted) return;
        if (result.error) {
          setError(!cached?.length);
          return;
        }
        const next = result.data ?? [];
        setError(false);
        setTypes(next);
        writeUserLocalCache(userId, CACHE_KEY, next);
      } catch {
        if (!signal?.aborted) setError(!cached?.length);
      }
    },
    [userId],
  );

  useEffect(() => {
    const abort = new AbortController();
    void reload(abort.signal);
    const onOnline = () => void reload(abort.signal);
    window.addEventListener("online", onOnline);
    return () => {
      abort.abort();
      window.removeEventListener("online", onOnline);
    };
  }, [reload]);

  return { types, error, reload };
}
