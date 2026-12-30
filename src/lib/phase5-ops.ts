import type { PriceChangeLabelEntry, DashboardKpiPreferences } from "@/lib/optional-features";

export type BalancerProduct = {
  id: string;
  name: string;
  code?: string | null;
  unit?: string | null;
  reorder_level?: number | string | null;
};

export type BalancerWarehouse = {
  id: string;
  name: string;
};

export type BalancerMinimum = {
  product_id: string;
  warehouse_id: string;
  min_qty: number | string | null;
};

export type SmartTransferSuggestion = {
  productId: string;
  productName: string;
  productCode: string | null;
  unit: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseId: string;
  toWarehouseName: string;
  suggestedQty: number;
  sourceQty: number;
  sourceReserve: number;
  targetQty: number;
  targetMin: number;
  priority: "critical" | "normal";
};

export function computeSmartTransferSuggestions(
  products: BalancerProduct[],
  warehouses: BalancerWarehouse[],
  minimums: BalancerMinimum[],
  getQty: (productId: string, warehouseId: string) => number,
  options?: { defaultMinQty?: number; maxSuggestions?: number },
): SmartTransferSuggestion[] {
  if (warehouses.length < 2 || products.length === 0) return [];
  const defaultMin = options?.defaultMinQty ?? 0;
  const maxSuggestions = options?.maxSuggestions ?? 50;

  const minMap = new Map<string, number>();
  for (const row of minimums) {
    const val = Number(row.min_qty ?? 0);
    if (Number.isFinite(val) && val >= 0) {
      minMap.set(`${row.product_id}:${row.warehouse_id}`, val);
    }
  }

  const suggestions: SmartTransferSuggestion[] = [];

  for (const product of products) {
    const fallbackProductMin = Math.max(0, Number(product.reorder_level ?? 0));
    const perWhMin = (whId: string) => {
      const explicit = minMap.get(`${product.id}:${whId}`);
      if (explicit !== undefined) return explicit;
      if (fallbackProductMin > 0) return Math.ceil(fallbackProductMin / warehouses.length);
      return defaultMin;
    };

    const deficits: Array<{
      wh: BalancerWarehouse;
      qty: number;
      min: number;
      need: number;
    }> = [];
    const surpluses: Array<{
      wh: BalancerWarehouse;
      qty: number;
      reserve: number;
      available: number;
    }> = [];

    for (const wh of warehouses) {
      const current = Math.max(0, Number(getQty(product.id, wh.id) || 0));
      const min = perWhMin(wh.id);
      if (min > 0 && current < min) {
        deficits.push({ wh, qty: current, min, need: min - current });
      } else if (min === 0 && current === 0) {
        deficits.push({ wh, qty: current, min: 1, need: 1 });
      } else if (current > min) {
        const reserve = Math.max(min, min > 0 ? min : 2);
        const available = current - reserve;
        if (available > 0) {
          surpluses.push({ wh, qty: current, reserve, available });
        }
      }
    }

    if (deficits.length === 0 || surpluses.length === 0) continue;

    deficits.sort((a, b) => {
      if (a.qty === 0 && b.qty > 0) return -1;
      if (b.qty === 0 && a.qty > 0) return 1;
      return b.need - a.need;
    });
    surpluses.sort((a, b) => b.available - a.available);

    for (const target of deficits) {
      let remaining = target.need;
      for (const source of surpluses) {
        if (remaining <= 0) break;
        if (source.wh.id === target.wh.id || source.available <= 0) continue;
        const isZeroDefault = target.min === 1 && target.qty === 0 && source.qty < 4;
        if (isZeroDefault) continue;

        const moveQty = Math.min(remaining, source.available);
        if (moveQty <= 0) continue;

        source.available -= moveQty;
        remaining -= moveQty;

        suggestions.push({
          productId: product.id,
          productName: product.name,
          productCode: product.code ?? null,
          unit: product.unit?.trim() || "حبة",
          fromWarehouseId: source.wh.id,
          fromWarehouseName: source.wh.name,
          toWarehouseId: target.wh.id,
          toWarehouseName: target.wh.name,
          suggestedQty: Number(moveQty.toFixed(2)),
          sourceQty: source.qty,
          sourceReserve: source.reserve,
          targetQty: target.qty,
          targetMin: target.min,
          priority: target.qty === 0 ? "critical" : "normal",
        });
      }
    }
  }

  suggestions.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === "critical" ? -1 : 1;
    return b.suggestedQty - a.suggestedQty;
  });

  return suggestions.slice(0, maxSuggestions);
}

export type PurchaseHistoryEntry = {
  productId: string;
  supplier: string;
  cost: number;
  date: string;
};

export type SupplierPriceStat = {
  supplier: string;
  latestCost: number;
  previousCost: number | null;
  minCost: number;
  maxCost: number;
  lastDate: string;
  orderCount: number;
  changePercent: number | null;
};

export type ProductPriceComparison = {
  productId: string;
  productName: string;
  latestCost: number;
  previousCost: number | null;
  bestSupplier: string;
  bestCost: number;
  highestSupplier: string;
  highestCost: number;
  spreadPercent: number;
  priceIncreasePercent: number | null;
  hasIncreaseAlert: boolean;
  suppliers: SupplierPriceStat[];
};

export function computeSupplierPriceComparisons(
  history: PurchaseHistoryEntry[],
  productNames: Map<string, string>,
  alertThresholdPercent = 5,
): ProductPriceComparison[] {
  const byProduct = new Map<string, PurchaseHistoryEntry[]>();
  for (const row of history) {
    const cost = Number(row.cost);
    if (!row.productId || !Number.isFinite(cost) || cost <= 0) continue;
    const supplier = row.supplier.trim() || "مورد غير محدد";
    const list = byProduct.get(row.productId) ?? [];
    list.push({ productId: row.productId, supplier, cost, date: row.date });
    byProduct.set(row.productId, list);
  }

  const results: ProductPriceComparison[] = [];

  for (const [productId, entries] of byProduct.entries()) {
    const sorted = [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const latest = sorted[0];
    if (!latest) continue;
    const previous = sorted.length > 1 ? sorted[1] : null;
    const priceIncreasePercent =
      previous && previous.cost > 0
        ? Number((((latest.cost - previous.cost) / previous.cost) * 100).toFixed(1))
        : null;

    const bySupplier = new Map<string, PurchaseHistoryEntry[]>();
    for (const item of sorted) {
      const sList = bySupplier.get(item.supplier) ?? [];
      sList.push(item);
      bySupplier.set(item.supplier, sList);
    }

    const suppliers: SupplierPriceStat[] = [];
    for (const [supplier, sEntries] of bySupplier.entries()) {
      const sLatest = sEntries[0]!;
      const sPrev = sEntries.length > 1 ? sEntries[1]! : null;
      const costs = sEntries.map((e) => e.cost);
      suppliers.push({
        supplier,
        latestCost: sLatest.cost,
        previousCost: sPrev ? sPrev.cost : null,
        minCost: Math.min(...costs),
        maxCost: Math.max(...costs),
        lastDate: sLatest.date,
        orderCount: sEntries.length,
        changePercent:
          sPrev && sPrev.cost > 0
            ? Number((((sLatest.cost - sPrev.cost) / sPrev.cost) * 100).toFixed(1))
            : null,
      });
    }

    suppliers.sort((a, b) => a.latestCost - b.latestCost);
    const best = suppliers[0]!;
    const highest = suppliers[suppliers.length - 1]!;
    const spreadPercent =
      best.latestCost > 0
        ? Number((((highest.latestCost - best.latestCost) / best.latestCost) * 100).toFixed(1))
        : 0;

    results.push({
      productId,
      productName: productNames.get(productId) ?? productId.slice(0, 8),
      latestCost: latest.cost,
      previousCost: previous ? previous.cost : null,
      bestSupplier: best.supplier,
      bestCost: best.latestCost,
      highestSupplier: highest.supplier,
      highestCost: highest.latestCost,
      spreadPercent,
      priceIncreasePercent,
      hasIncreaseAlert:
        priceIncreasePercent !== null && priceIncreasePercent >= alertThresholdPercent,
      suppliers,
    });
  }

  results.sort((a, b) => {
    if (a.hasIncreaseAlert !== b.hasIncreaseAlert) return a.hasIncreaseAlert ? -1 : 1;
    return b.spreadPercent - a.spreadPercent;
  });

  return results;
}

export function mergePriceChangeQueue(
  existing: PriceChangeLabelEntry[],
  updates: PriceChangeLabelEntry[],
  maxItems = 120,
): PriceChangeLabelEntry[] {
  const byKey = new Map<string, PriceChangeLabelEntry>();
  for (const item of updates) {
    byKey.set(`${item.productId}:${item.tier}`, item);
  }
  for (const item of existing) {
    const key = `${item.productId}:${item.tier}`;
    if (!byKey.has(key)) byKey.set(key, item);
  }
  return [...byKey.values()]
    .sort((a, b) => (a.changedAt < b.changedAt ? 1 : a.changedAt > b.changedAt ? -1 : 0))
    .slice(0, maxItems);
}

export function renderQuickWhatsAppTemplate(
  template: string,
  values: Record<string, string | number | null | undefined>,
): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => {
    const value = values[key];
    if (value === null || value === undefined || value === "") {
      return `{{${key}}}`;
    }
    return String(value);
  });
}

export function resolveDashboardKpiItems<T extends { id: string }>(
  available: T[],
  prefs: DashboardKpiPreferences,
  includeHidden = false,
): Array<T & { visible: boolean }> {
  const hiddenSet = new Set(prefs.hidden);
  const rank = new Map<string, number>();
  prefs.order.forEach((id, idx) => rank.set(id, idx));

  const sorted = [...available].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });

  const mapped = sorted.map((item) => ({
    ...item,
    visible: !hiddenSet.has(item.id),
  }));

  return includeHidden ? mapped : mapped.filter((item) => item.visible);
}
