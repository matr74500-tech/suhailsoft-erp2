import { useEffect, useRef } from "react";

/** A checkout continuation must not act on another session or an unmounted screen. */
export function useActiveSaleOwner(ownerId: string | undefined) {
  const currentOwner = useRef(ownerId);
  currentOwner.current = ownerId;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return () => mounted.current && currentOwner.current === ownerId;
}
