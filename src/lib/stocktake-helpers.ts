import { matchesSearch } from "@/lib/arabic";
import { countDiff } from "@/lib/inventory-utils";

export type StocktakeProductLike = {
  id: string;
  name: string;
  code?: string | null;
  barcode?: string | null;
  custom_barcode?: string | null;
  category_id?: string | null;
  shelf?: string | null;
  unit?: string | null;
  major_unit?: string | null;
  pack_capacity?: number | null;
  cost?: number | null;
  price?: number | null;
};

export type StocktakeDraftScopes = Record<string, Record<string, string>>;
export type StocktakeStatusFilter = "all" | "uncounted" | "counted" | "diff" | "matched";
export type StocktakeMergeMode = "sum" | "max" | "replace";

export type StocktakeSessionItem = {
  product_id: string;
  code?: string | null;
  barcode?: string | null;
  name?: string;
  quantity: number;
};

export type StocktakeSessionFile = {
  version: 1;
  exported_at: string;
  exported_by?: string | undefined;
  warehouse_id?: string | undefined;
  warehouse_name?: string | undefined;
  kind?: "initial" | "count" | undefined;
  items: StocktakeSessionItem[];
};

const MAX_SAVED_DRAFT_CHARS = 500_000;

export function readStocktakeDrafts(storageKey: string): StocktakeDraftScopes {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw || raw.length > MAX_SAVED_DRAFT_CHARS) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const cleaned: StocktakeDraftScopes = {};
    for (const [scopeKey, values] of Object.entries(parsed as Record<string, unknown>)) {
      if (!values || typeof values !== "object" || Array.isArray(values)) continue;
      const scopeMap: Record<string, string> = {};
      for (const [productId, qtyStr] of Object.entries(values as Record<string, unknown>)) {
        if (typeof qtyStr === "string" && qtyStr.trim() !== "") {
          scopeMap[productId] = qtyStr;
        }
      }
      if (Object.keys(scopeMap).length > 0) cleaned[scopeKey] = scopeMap;
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function writeStocktakeDrafts(storageKey: string, scopes: StocktakeDraftScopes): void {
  if (typeof localStorage === "undefined") return;
  try {
    const nonEmpty: StocktakeDraftScopes = {};
    for (const [scopeKey, values] of Object.entries(scopes)) {
      const entries = Object.entries(values).filter(([, v]) => v.trim() !== "");
      if (entries.length > 0) nonEmpty[scopeKey] = Object.fromEntries(entries);
    }
    if (Object.keys(nonEmpty).length === 0) {
      localStorage.removeItem(storageKey);
      return;
    }
    const serialized = JSON.stringify(nonEmpty);
    if (serialized.length <= MAX_SAVED_DRAFT_CHARS) {
      localStorage.setItem(storageKey, serialized);
    }
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function collectUniqueShelves(products: readonly StocktakeProductLike[]): string[] {
  const seen = new Set<string>();
  for (const product of products) {
    const shelf = product.shelf?.trim();
    if (shelf) seen.add(shelf);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b, "ar"));
}

export function getMajorPackFactor(
  product: Pick<StocktakeProductLike, "pack_capacity">,
): number | null {
  const factor = Number(product.pack_capacity);
  return Number.isFinite(factor) && factor > 1 ? factor : null;
}

export function combineMajorMinorQty(majorRaw: string, minorRaw: string, factor: number): string {
  const mEmpty = majorRaw.trim() === "";
  const nEmpty = minorRaw.trim() === "";
  if (mEmpty && nEmpty) return "";
  const major = mEmpty ? 0 : Number(majorRaw);
  const minor = nEmpty ? 0 : Number(minorRaw);
  if (!Number.isFinite(major) || !Number.isFinite(minor) || major < 0 || minor < 0) return "";
  const total = Math.round((major * factor + minor) * 1000) / 1000;
  return String(total);
}

export function splitQtyToMajorMinor(
  totalRaw: string | undefined,
  factor: number,
): { major: string; minor: string } {
  if (!totalRaw || totalRaw.trim() === "") return { major: "", minor: "" };
  const total = Number(totalRaw);
  if (!Number.isFinite(total) || total < 0 || !Number.isFinite(factor) || factor <= 1) {
    return { major: "", minor: totalRaw };
  }
  const major = Math.floor(total / factor);
  const minor = Math.round((total - major * factor) * 1000) / 1000;
  return {
    major: major > 0 ? String(major) : "",
    minor: minor > 0 || major === 0 ? String(minor) : "",
  };
}

export type StocktakeFilterOptions = {
  query: string;
  categoryId: string;
  shelf: string;
  statusFilter: StocktakeStatusFilter;
  drafts: Record<string, string>;
  qtyFn: (productId: string, warehouseId?: string) => number;
  warehouseId?: string | undefined;
};

export function filterStocktakeProducts<T extends StocktakeProductLike>(
  products: readonly T[],
  options: StocktakeFilterOptions,
): T[] {
  const { query, categoryId, shelf, statusFilter, drafts, qtyFn, warehouseId } = options;
  return products.filter((p) => {
    if (categoryId !== "all" && (p.category_id ?? "") !== categoryId) return false;
    if (shelf === "__none" && p.shelf?.trim()) return false;
    if (shelf !== "all" && shelf !== "__none" && (p.shelf?.trim() ?? "") !== shelf) return false;
    if (
      query.trim() &&
      !matchesSearch([p.name, p.code, p.barcode, p.custom_barcode, p.shelf], query)
    ) {
      return false;
    }
    const rawDraft = drafts[p.id];
    const hasDraft = rawDraft !== undefined && rawDraft.trim() !== "";
    if (statusFilter === "uncounted" && hasDraft) return false;
    if (statusFilter === "counted" && !hasDraft) return false;
    if (statusFilter === "diff" || statusFilter === "matched") {
      if (!hasDraft) return false;
      const numVal = Number(rawDraft);
      if (!Number.isFinite(numVal)) return false;
      const diff = countDiff(qtyFn(p.id, warehouseId), numVal).diff;
      if (statusFilter === "diff" && diff === 0) return false;
      if (statusFilter === "matched" && diff !== 0) return false;
    }
    return true;
  });
}

export type StocktakeStats = {
  total: number;
  counted: number;
  matched: number;
  surplusCount: number;
  shortageCount: number;
  surplusQty: number;
  shortageQty: number;
  surplusValue: number;
  shortageValue: number;
  netValue: number;
  progressPct: number;
};

export function computeStocktakeStats(
  products: readonly StocktakeProductLike[],
  drafts: Record<string, string>,
  qtyFn: (productId: string, warehouseId?: string) => number,
  warehouseId?: string | undefined,
): StocktakeStats {
  let counted = 0;
  let matched = 0;
  let surplusCount = 0;
  let shortageCount = 0;
  let surplusQty = 0;
  let shortageQty = 0;
  let surplusValue = 0;
  let shortageValue = 0;

  for (const p of products) {
    const raw = drafts[p.id];
    if (raw === undefined || raw.trim() === "") continue;
    const countedNum = Number(raw);
    if (!Number.isFinite(countedNum) || countedNum < 0) continue;
    counted++;
    const diff = countDiff(qtyFn(p.id, warehouseId), countedNum).diff;
    const unitCost = Number(p.cost) || 0;
    if (diff === 0) {
      matched++;
    } else if (diff > 0) {
      surplusCount++;
      surplusQty += diff;
      surplusValue += diff * unitCost;
    } else {
      shortageCount++;
      const abs = Math.abs(diff);
      shortageQty += abs;
      shortageValue += abs * unitCost;
    }
  }

  const total = products.length;
  const progressPct = total > 0 ? Math.round((counted / total) * 100) : 0;
  return {
    total,
    counted,
    matched,
    surplusCount,
    shortageCount,
    surplusQty: Math.round(surplusQty * 1000) / 1000,
    shortageQty: Math.round(shortageQty * 1000) / 1000,
    surplusValue: Math.round(surplusValue * 100) / 100,
    shortageValue: Math.round(shortageValue * 100) / 100,
    netValue: Math.round((surplusValue - shortageValue) * 100) / 100,
    progressPct,
  };
}

export function buildStocktakeSessionJson(params: {
  warehouseId?: string | undefined;
  warehouseName?: string | undefined;
  kind: "initial" | "count";
  exportedBy?: string | undefined;
  drafts: Record<string, string>;
  products: readonly StocktakeProductLike[];
}): string {
  const byId = new Map(params.products.map((p) => [p.id, p]));
  const items: StocktakeSessionItem[] = [];
  for (const [productId, raw] of Object.entries(params.drafts)) {
    if (raw.trim() === "") continue;
    const quantity = Number(raw);
    if (!Number.isFinite(quantity) || quantity < 0) continue;
    const p = byId.get(productId);
    items.push({
      product_id: productId,
      ...(p?.code ? { code: p.code } : {}),
      ...(p?.barcode || p?.custom_barcode ? { barcode: p.barcode || p.custom_barcode } : {}),
      ...(p?.name ? { name: p.name } : {}),
      quantity,
    });
  }
  const payload: StocktakeSessionFile = {
    version: 1,
    exported_at: new Date().toISOString(),
    exported_by: params.exportedBy,
    warehouse_id: params.warehouseId,
    warehouse_name: params.warehouseName,
    kind: params.kind,
    items,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseStocktakeSessionJson(text: string): StocktakeSessionFile {
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("ملف الجلسة غير صالح.");
  }
  const obj = parsed as Partial<StocktakeSessionFile>;
  if (!Array.isArray(obj.items)) {
    throw new Error("ملف الجلسة لا يحتوي على قائمة أصناف صالحة.");
  }
  const items: StocktakeSessionItem[] = [];
  for (const entry of obj.items) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Partial<StocktakeSessionItem>;
    const quantity = Number(row.quantity);
    if (!Number.isFinite(quantity) || quantity < 0) continue;
    const product_id = typeof row.product_id === "string" ? row.product_id.trim() : "";
    const code = typeof row.code === "string" ? row.code.trim() : undefined;
    const barcode = typeof row.barcode === "string" ? row.barcode.trim() : undefined;
    if (!product_id && !code && !barcode) continue;
    items.push({
      product_id,
      ...(code ? { code } : {}),
      ...(barcode ? { barcode } : {}),
      ...(typeof row.name === "string" ? { name: row.name } : {}),
      quantity,
    });
  }
  return {
    version: 1,
    exported_at: typeof obj.exported_at === "string" ? obj.exported_at : new Date().toISOString(),
    exported_by: typeof obj.exported_by === "string" ? obj.exported_by : undefined,
    warehouse_id: typeof obj.warehouse_id === "string" ? obj.warehouse_id : undefined,
    warehouse_name: typeof obj.warehouse_name === "string" ? obj.warehouse_name : undefined,
    kind: obj.kind === "initial" || obj.kind === "count" ? obj.kind : undefined,
    items,
  };
}

export function mergeStocktakeDrafts(
  baseDrafts: Record<string, string>,
  incomingItems: readonly StocktakeSessionItem[],
  products: readonly StocktakeProductLike[],
  mode: StocktakeMergeMode,
): { merged: Record<string, string>; matchedCount: number; skippedCount: number } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const byCode = new Map<string, StocktakeProductLike>();
  const byBarcode = new Map<string, StocktakeProductLike>();
  for (const p of products) {
    if (p.code?.trim()) byCode.set(p.code.trim(), p);
    if (p.barcode?.trim()) byBarcode.set(p.barcode.trim(), p);
    if (p.custom_barcode?.trim()) byBarcode.set(p.custom_barcode.trim(), p);
  }

  const merged: Record<string, string> = { ...baseDrafts };
  let matchedCount = 0;
  let skippedCount = 0;

  for (const item of incomingItems) {
    const product =
      (item.product_id ? byId.get(item.product_id) : undefined) ??
      (item.barcode ? byBarcode.get(item.barcode.trim()) : undefined) ??
      (item.code ? byCode.get(item.code.trim()) : undefined);
    if (!product) {
      skippedCount++;
      continue;
    }
    matchedCount++;
    const existingRaw = merged[product.id];
    const hasExisting = existingRaw !== undefined && existingRaw.trim() !== "";
    const existingNum = hasExisting ? Number(existingRaw) || 0 : 0;
    let nextVal = item.quantity;
    if (hasExisting) {
      if (mode === "sum") nextVal = existingNum + item.quantity;
      else if (mode === "max") nextVal = Math.max(existingNum, item.quantity);
    }
    merged[product.id] = String(Math.round(nextVal * 1000) / 1000);
  }

  return { merged, matchedCount, skippedCount };
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type StocktakePrintRow = {
  code: string;
  barcode: string;
  name: string;
  shelf: string;
  unit: string;
  bookQty: number;
  countedQty: string;
  diff: number | null;
  costVariance: number | null;
};

export function buildStocktakeSheetHtml(params: {
  title: string;
  warehouseName: string;
  kindLabel: string;
  blind: boolean;
  showCost: boolean;
  rows: readonly StocktakePrintRow[];
  generatedAt?: string;
}): string {
  const dateStr = params.generatedAt ?? new Date().toLocaleString("ar-YE");
  const rowsHtml = params.rows
    .map((r, i) => {
      if (params.blind) {
        return `<tr>
          <td>${i + 1}</td>
          <td dir="ltr">${escapeHtml(r.barcode || r.code)}</td>
          <td>${escapeHtml(r.name)}</td>
          <td>${escapeHtml(r.shelf || "—")}</td>
          <td>${escapeHtml(r.unit || "حبة")}</td>
          <td class="box"></td>
          <td class="box"></td>
        </tr>`;
      }
      const diffClass = r.diff === null ? "" : r.diff > 0 ? "pos" : r.diff < 0 ? "neg" : "";
      return `<tr>
        <td>${i + 1}</td>
        <td dir="ltr">${escapeHtml(r.barcode || r.code)}</td>
        <td>${escapeHtml(r.name)}</td>
        <td>${escapeHtml(r.shelf || "—")}</td>
        <td>${escapeHtml(r.unit || "حبة")}</td>
        <td class="num">${escapeHtml(r.bookQty)}</td>
        <td class="num">${escapeHtml(r.countedQty || "—")}</td>
        <td class="num ${diffClass}">${r.diff === null ? "—" : escapeHtml(r.diff > 0 ? `+${r.diff}` : r.diff)}</td>
        ${params.showCost ? `<td class="num ${diffClass}">${r.costVariance === null ? "—" : escapeHtml(r.costVariance.toFixed(2))}</td>` : ""}
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(params.title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; color: #111; margin: 18px; font-size: 12px; }
    h1 { font-size: 18px; margin: 0 0 6px; }
    .meta { color: #555; margin-bottom: 12px; display: flex; gap: 16px; flex-wrap: wrap; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: right; }
    th { background: #f1f5f9; font-weight: 700; }
    td.num { text-align: center; font-variant-numeric: tabular-nums; }
    td.box { width: 88px; }
    td.pos { color: #15803d; font-weight: 700; }
    td.neg { color: #b91c1c; font-weight: 700; }
    .signs { margin-top: 28px; display: flex; justify-content: space-between; font-weight: 600; }
    @media print { body { margin: 8px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(params.title)}</h1>
  <div class="meta">
    <span><strong>المستودع:</strong> ${escapeHtml(params.warehouseName)}</span>
    <span><strong>النوع:</strong> ${escapeHtml(params.kindLabel)}</span>
    <span><strong>عدد الأصناف:</strong> ${params.rows.length}</span>
    <span><strong>التاريخ:</strong> ${escapeHtml(dateStr)}</span>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>الباركود / الكود</th>
        <th>اسم الصنف</th>
        <th>الرف</th>
        <th>الوحدة</th>
        ${
          params.blind
            ? `<th>الكمية الفعلية</th><th>ملاحظات</th>`
            : `<th>الرصيد الدفتري</th><th>الفعلي</th><th>الفرق</th>${params.showCost ? "<th>فرق التكلفة</th>" : ""}`
        }
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="signs">
    <span>توقيع القائم بالجرد: __________________</span>
    <span>اعتماد المدير: __________________</span>
  </div>
</body>
</html>`;
}
