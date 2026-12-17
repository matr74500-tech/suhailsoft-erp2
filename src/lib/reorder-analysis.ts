/** Client-safe shapes and the row-building rule for the reorder assistant. */
export type ReorderInputRow = {
  name: string;
  unit: string | null;
  stock: number;
  reorderLevel: number;
  reorderQty: number;
  sold: number;
  pendingReorder: number;
};

export type ReorderSuggestion = {
  product: string;
  current_stock: number | null;
  suggested_qty: number;
  priority: "عاجل" | "متوسط" | "منخفض";
  reason: string;
};

export type ReorderAnalysisResult =
  | { ok: false; error: string }
  | {
      ok: true;
      summary: string;
      answer: string;
      suggestions: ReorderSuggestion[];
      itemsAnalyzed: number;
      salesLines: number;
      salesAvailable: boolean;
    };

export const MAX_REORDER_ROWS = 300;
export const REORDER_PERIODS = [30, 60, 90] as const;

export function calculateSupplyAlerts(
  products: ProductLike[],
  stock: QtyLine[],
  sales: QtyLine[],
  pendingReorders: QtyLine[],
): ReorderSuggestion[] {
  const stockBy = sumBy(stock);
  const soldBy = sumBy(sales);
  const pendingBy = sumBy(pendingReorders);

  // Build product lookup for reorder level
  const reorderLevelByProduct = new Map(products.map((p) => [p.id, Number(p.reorder_level) || 0]));

  return products
    .map((p) => {
      const s = stockBy.get(p.id) ?? 0;
      const sold = soldBy.get(p.id) ?? 0;
      const pending = pendingBy.get(p.id) ?? 0;
      const reorderLevel = reorderLevelByProduct.get(p.id) ?? 0;
      const reorderQty = Number(p.reorder_qty) || 0;

      // Determine priority based on urgency
      let priority: "عاجل" | "متوسط" | "منخفض" = "منخفض";
      if (reorderLevel > 0 && s <= reorderLevel) priority = "عاجل";
      else if (reorderLevel > 0 && s <= reorderLevel * 2) priority = "متوسط";

      // Calculate suggested quantity considering pending reorders
      const netNeeded = Math.max(0, reorderLevel - s + pending);
      const suggestedQty = reorderQty > 0 ? reorderQty : netNeeded;

      // Build reason with key metrics
      const reason = `الرصيد: ${s}, المباع: ${sold}, المعلّق: ${pending}, الحد: ${reorderLevel}`;

      return {
        product: p.name ?? p.code ?? "صنف بدون اسم",
        current_stock: s > 0 ? s : null,
        suggested_qty: suggestedQty,
        priority,
        reason,
      };
    })
    .filter((item) => {
      const rl = reorderLevelByProduct.get(item.product) ?? 0;
      return (
        rl > 0 &&
        (item.current_stock === null || item.current_stock <= rl || item.suggested_qty > 0)
      );
    })
    .sort((a, b) => {
      const priorityOrder = { عاجل: 3, متوسط: 2, منخفض: 1 };
      return (
        priorityOrder[b.priority] - priorityOrder[a.priority] ||
        (b.current_stock ?? 0) - (a.current_stock ?? 0)
      );
    });
}

type ProductLike = {
  id: string;
  name: string | null;
  code: string | null;
  unit: string | null;
  reorder_level: number;
  reorder_qty: number;
};
type QtyLine = { product_id: string; quantity: number };

const sumBy = (lines: QtyLine[]) => {
  const totals = new Map<string, number>();
  for (const l of lines)
    totals.set(l.product_id, (totals.get(l.product_id) ?? 0) + Number(l.quantity));
  return totals;
};

const isLow = (r: ReorderInputRow) => r.reorderLevel > 0 && r.stock <= r.reorderLevel;

/**
 * Keeps only items worth sending to the model: those at or below their reorder level
 * (the same rule the inventory screen uses for "ناقص") and those sold in the period.
 * Low items come first, then best sellers; the list is capped.
 */
export function buildReorderRows(
  products: ProductLike[],
  stock: QtyLine[],
  sales: QtyLine[],
  pendingReorders: QtyLine[],
): ReorderInputRow[] {
  const stockBy = sumBy(stock);
  const soldBy = sumBy(sales);
  const pendingBy = sumBy(pendingReorders);
  return products
    .map((p) => ({
      name: p.name ?? p.code ?? "صنف بدون اسم",
      unit: p.unit,
      stock: stockBy.get(p.id) ?? 0,
      reorderLevel: Number(p.reorder_level) || 0,
      reorderQty: Number(p.reorder_qty) || 0,
      sold: soldBy.get(p.id) ?? 0,
      pendingReorder: pendingBy.get(p.id) ?? 0,
    }))
    .filter((r) => isLow(r) || r.sold > 0)
    .sort((a, b) => Number(isLow(b)) - Number(isLow(a)) || b.sold - a.sold)
    .slice(0, MAX_REORDER_ROWS);
}
