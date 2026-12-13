import { createContext } from "react";
import type { useInventoryData } from "./use-inventory";

export const InventoryContext = createContext<{
  inventory: ReturnType<typeof useInventoryData>;
  activate: () => void;
} | null>(null);
