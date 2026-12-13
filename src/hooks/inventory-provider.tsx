import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/use-auth";
import { InventoryContext } from "./inventory-context";
import { useInventoryData } from "./use-inventory";

function InventorySession({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false);
  const activate = useCallback(() => setActive(true), []);
  const inventory = useInventoryData(active);
  const value = useMemo(() => ({ activate, inventory }), [activate, inventory]);
  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
}

export function InventoryProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return <InventorySession key={session?.user.id ?? "signed-out"}>{children}</InventorySession>;
}
