import type { Warehouse } from "@/hooks/use-inventory";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Changing a line never changes the warehouse of other lines in the invoice. */
export function SaleLineWarehouse({
  productName,
  productId,
  warehouseId,
  warehouses,
  qty,
  canSeeQuantity,
  compact = false,
  onChange,
}: {
  productName: string;
  productId: string;
  warehouseId: string;
  warehouses: readonly Pick<Warehouse, "id" | "name">[];
  qty: (productId: string, warehouseId?: string) => number;
  canSeeQuantity: boolean;
  compact?: boolean;
  onChange: (warehouseId: string) => void;
}) {
  return (
    <Select value={warehouseId} onValueChange={onChange}>
      <SelectTrigger
        aria-label={`مستودع ${productName}`}
        className={
          compact
            ? "h-7 w-full min-w-0 max-w-full bg-card px-1.5 text-[11px] font-medium"
            : "h-9 min-w-36"
        }
      >
        <SelectValue placeholder="المستودع" />
      </SelectTrigger>
      <SelectContent>
        {warehouses.map((warehouse) => (
          <SelectItem key={warehouse.id} value={warehouse.id}>
            {warehouse.name}
            {canSeeQuantity ? ` · المتاح بالأساس: ${qty(productId, warehouse.id)}` : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
