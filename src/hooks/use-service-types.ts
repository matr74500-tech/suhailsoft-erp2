import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { ServiceType } from "@/lib/service-orders";

export function useServiceTypes() {
  const [types, setTypes] = useState<ServiceType[]>([]);
  const [error, setError] = useState(false);
  async function reload(signal?: AbortSignal) {
    const request = supabase.from("service_types").select("*").order("name");
    const result = await (signal ? request.abortSignal(signal) : request);
    if (signal?.aborted) return;
    setError(Boolean(result.error));
    if (!result.error) setTypes(result.data ?? []);
  }
  useEffect(() => {
    const abort = new AbortController();
    void reload(abort.signal);
    return () => abort.abort();
  }, []);
  return { types, error, reload };
}
