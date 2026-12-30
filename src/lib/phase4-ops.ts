export function escapeHtmlText(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!,
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Demand Forecasting & Smart Reorder Quantities                           */
/* -------------------------------------------------------------------------- */

export interface ForecastProductInput {
  id: string;
  name: string;
  code?: string | null | undefined;
  unit?: string | null | undefined;
  cost?: number | null | undefined;
  reorder_level?: number | null | undefined;
}

export interface ForecastSaleItemInput {
  product_id: string;
  quantity: number;
  created_at?: string | null | undefined;
}

export type StockoutRisk = "critical" | "warning" | "healthy" | "idle";

export interface DemandForecastRow {
  productId: string;
  productName: string;
  code: string;
  unit: string;
  currentStock: number;
  soldInWindow: number;
  dailyVelocity: number;
  daysOfCover: number | null;
  suggestedQty: number;
  estimatedCost: number;
  risk: StockoutRisk;
}

export function computeDemandForecasts(
  products: readonly ForecastProductInput[],
  salesItems: readonly ForecastSaleItemInput[],
  getStock: (productId: string) => number,
  windowDays: number,
  targetCoverDays = 30,
): DemandForecastRow[] {
  const safeWindow = Math.max(1, windowDays);
  const safeTarget = Math.max(1, targetCoverDays);
  const soldByProduct = new Map<string, number>();

  for (const item of salesItems) {
    const q = Number(item.quantity) || 0;
    if (q <= 0) continue;
    soldByProduct.set(item.product_id, (soldByProduct.get(item.product_id) ?? 0) + q);
  }

  const rows: DemandForecastRow[] = products.map((p) => {
    const currentStock = Math.max(0, Number(getStock(p.id)) || 0);
    const soldInWindow = Math.round((soldByProduct.get(p.id) ?? 0) * 100) / 100;
    const dailyVelocity = soldInWindow / safeWindow;
    const daysOfCover =
      dailyVelocity > 0 ? Math.round((currentStock / dailyVelocity) * 10) / 10 : null;
    const needed = dailyVelocity > 0 ? dailyVelocity * safeTarget : Number(p.reorder_level || 0);
    const suggestedQty =
      dailyVelocity > 0 && currentStock < needed
        ? Math.max(1, Math.ceil(needed - currentStock))
        : 0;
    const unitCost = Math.max(0, Number(p.cost || 0));

    let risk: StockoutRisk = "idle";
    if (dailyVelocity > 0 && daysOfCover !== null) {
      if (daysOfCover <= 7 || currentStock <= 0) risk = "critical";
      else if (daysOfCover <= safeTarget * 0.6) risk = "warning";
      else risk = "healthy";
    } else if (currentStock <= 0) {
      risk = "critical";
    }

    return {
      productId: p.id,
      productName: p.name,
      code: p.code ?? "",
      unit: p.unit ?? "حبة",
      currentStock,
      soldInWindow,
      dailyVelocity: Math.round(dailyVelocity * 100) / 100,
      daysOfCover,
      suggestedQty,
      estimatedCost: Math.round(suggestedQty * unitCost * 100) / 100,
      risk,
    };
  });

  const riskRank: Record<StockoutRisk, number> = {
    critical: 0,
    warning: 1,
    healthy: 2,
    idle: 3,
  };
  return rows.sort(
    (a, b) =>
      riskRank[a.risk] - riskRank[b.risk] ||
      b.suggestedQty - a.suggestedQty ||
      b.dailyVelocity - a.dailyVelocity,
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Cashier Performance & Shift Discrepancy Audit                           */
/* -------------------------------------------------------------------------- */

export interface AuditInvoiceInput {
  created_by?: string | null | undefined;
  total_yer: number;
  discount_yer?: number | null | undefined;
  status: string;
}

export interface AuditReturnInput {
  created_by?: string | null | undefined;
  total_yer: number;
  status: string;
}

export interface AuditShiftInput {
  opened_by?: string | null | undefined;
  closed_by?: string | null | undefined;
  status: string;
  difference?: unknown;
}

export interface CashierPerformanceRow {
  operatorId: string;
  operatorLabel: string;
  invoiceCount: number;
  grossSales: number;
  discountTotal: number;
  returnCount: number;
  returnsTotal: number;
  netSales: number;
  averageTicket: number;
  shiftCount: number;
  totalVarianceYer: number;
  maxAbsVarianceYer: number;
  discrepancyShifts: number;
}

function extractYerDifference(diff: unknown): number {
  if (typeof diff === "number" && Number.isFinite(diff)) return diff;
  if (!diff || typeof diff !== "object") return 0;
  const record = diff as Record<string, unknown>;
  const yer = Number(record["YER"] ?? record["yer"] ?? 0);
  return Number.isFinite(yer) ? yer : 0;
}

export function computeCashierPerformance(
  invoices: readonly AuditInvoiceInput[],
  returns: readonly AuditReturnInput[],
  shifts: readonly AuditShiftInput[],
  nameByUserId: ReadonlyMap<string, string> = new Map(),
): CashierPerformanceRow[] {
  const map = new Map<string, CashierPerformanceRow>();
  const ensure = (id: string | null | undefined): CashierPerformanceRow => {
    const key = id && id.trim() ? id.trim() : "unknown";
    let row = map.get(key);
    if (!row) {
      row = {
        operatorId: key,
        operatorLabel:
          key === "unknown" ? "غير محدد" : (nameByUserId.get(key) ?? `مستخدم ${key.slice(0, 6)}`),
        invoiceCount: 0,
        grossSales: 0,
        discountTotal: 0,
        returnCount: 0,
        returnsTotal: 0,
        netSales: 0,
        averageTicket: 0,
        shiftCount: 0,
        totalVarianceYer: 0,
        maxAbsVarianceYer: 0,
        discrepancyShifts: 0,
      };
      map.set(key, row);
    }
    return row;
  };

  for (const inv of invoices) {
    if (inv.status !== "posted") continue;
    const row = ensure(inv.created_by);
    row.invoiceCount += 1;
    row.grossSales += Number(inv.total_yer) || 0;
    row.discountTotal += Number(inv.discount_yer) || 0;
  }

  for (const ret of returns) {
    if (ret.status !== "posted") continue;
    const row = ensure(ret.created_by);
    row.returnCount += 1;
    row.returnsTotal += Number(ret.total_yer) || 0;
  }

  for (const shift of shifts) {
    if (shift.status !== "closed") continue;
    const row = ensure(shift.closed_by ?? shift.opened_by);
    const diff = extractYerDifference(shift.difference);
    row.shiftCount += 1;
    row.totalVarianceYer += diff;
    const absDiff = Math.abs(diff);
    if (absDiff > row.maxAbsVarianceYer) row.maxAbsVarianceYer = absDiff;
    if (absDiff > 0.01) row.discrepancyShifts += 1;
  }

  return Array.from(map.values())
    .map((r) => {
      const netSales = r.grossSales - r.returnsTotal;
      return {
        ...r,
        grossSales: Math.round(r.grossSales * 100) / 100,
        discountTotal: Math.round(r.discountTotal * 100) / 100,
        returnsTotal: Math.round(r.returnsTotal * 100) / 100,
        netSales: Math.round(netSales * 100) / 100,
        averageTicket:
          r.invoiceCount > 0 ? Math.round((r.grossSales / r.invoiceCount) * 100) / 100 : 0,
        totalVarianceYer: Math.round(r.totalVarianceYer * 100) / 100,
        maxAbsVarianceYer: Math.round(r.maxAbsVarianceYer * 100) / 100,
      };
    })
    .sort((a, b) => b.netSales - a.netSales || b.invoiceCount - a.invoiceCount);
}

/* -------------------------------------------------------------------------- */
/* 3. Customer Loyalty Tiers & Dormant Customer Alerts                        */
/* -------------------------------------------------------------------------- */

export type LoyaltyTierName = "برونزي" | "فضي" | "ذهبي" | "بلاتيني";

export interface LoyaltyCustomerInput {
  id: string;
  name: string;
  phone?: string | null | undefined;
}

export interface LoyaltyInvoiceInput {
  customer_id?: string | null | undefined;
  total_yer: number;
  document_date?: string | null | undefined;
  created_at?: string | null | undefined;
  status: string;
}

export interface CustomerLoyaltyInsight {
  customerId: string;
  name: string;
  phone: string;
  invoiceCount: number;
  totalSpent: number;
  points: number;
  estimatedRewardYer: number;
  tier: LoyaltyTierName;
  lastPurchaseDate: string | null;
  daysSinceLastPurchase: number | null;
  isDormant: boolean;
}

export function resolveLoyaltyTier(totalSpent: number): LoyaltyTierName {
  if (totalSpent >= 1_000_000) return "بلاتيني";
  if (totalSpent >= 400_000) return "ذهبي";
  if (totalSpent >= 150_000) return "فضي";
  return "برونزي";
}

export function computeCustomerLoyaltyAndDormancy(
  customers: readonly LoyaltyCustomerInput[],
  invoices: readonly LoyaltyInvoiceInput[],
  options: {
    todayIso?: string;
    dormancyDays?: number;
    yerPerPoint?: number;
    rewardValuePerPoint?: number;
  } = {},
): {
  insights: CustomerLoyaltyInsight[];
  dormant: CustomerLoyaltyInsight[];
  vip: CustomerLoyaltyInsight[];
} {
  const todayStr = options.todayIso ?? new Date().toISOString().slice(0, 10);
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  const dormancyDays = options.dormancyDays ?? 45;
  const yerPerPoint = Math.max(1, options.yerPerPoint ?? 1000);
  const rewardValuePerPoint = Math.max(0, options.rewardValuePerPoint ?? 10);

  const stats = new Map<string, { count: number; total: number; lastDate: string | null }>();
  for (const inv of invoices) {
    if (inv.status !== "posted" || !inv.customer_id) continue;
    const prev = stats.get(inv.customer_id) ?? { count: 0, total: 0, lastDate: null };
    const dateStr = (inv.document_date || inv.created_at || "").slice(0, 10) || null;
    prev.count += 1;
    prev.total += Number(inv.total_yer) || 0;
    if (dateStr && (!prev.lastDate || dateStr > prev.lastDate)) prev.lastDate = dateStr;
    stats.set(inv.customer_id, prev);
  }

  const insights: CustomerLoyaltyInsight[] = customers.map((c) => {
    const s = stats.get(c.id) ?? { count: 0, total: 0, lastDate: null };
    const totalSpent = Math.round(s.total * 100) / 100;
    const points = Math.floor(totalSpent / yerPerPoint);
    let daysSinceLastPurchase: number | null = null;
    if (s.lastDate) {
      const lastMs = new Date(`${s.lastDate}T00:00:00Z`).getTime();
      daysSinceLastPurchase = Math.max(0, Math.floor((todayMs - lastMs) / 86_400_000));
    }
    const isDormant =
      s.count > 0 && daysSinceLastPurchase !== null && daysSinceLastPurchase >= dormancyDays;

    return {
      customerId: c.id,
      name: c.name,
      phone: (c.phone ?? "").trim(),
      invoiceCount: s.count,
      totalSpent,
      points,
      estimatedRewardYer: Math.round(points * rewardValuePerPoint),
      tier: resolveLoyaltyTier(totalSpent),
      lastPurchaseDate: s.lastDate,
      daysSinceLastPurchase,
      isDormant,
    };
  });

  const dormant = insights
    .filter((x) => x.isDormant)
    .sort((a, b) => (b.daysSinceLastPurchase ?? 0) - (a.daysSinceLastPurchase ?? 0));

  const vip = insights.filter((x) => x.totalSpent > 0).sort((a, b) => b.totalSpent - a.totalSpent);

  return { insights, dormant, vip };
}

export function buildWinBackWhatsAppText(
  customerName: string,
  shopName: string,
  daysAway: number | null,
  points: number,
  discountPct = 5,
): string {
  const greeting = daysAway ? `افتقدناك منذ ${daysAway} يوماً` : "يسعدنا تواصلكم الدائم";
  const pointsLine =
    points > 0 ? `\nلديكم حالياً رصيد ${points} نقطة ولاء جاهزة للاستفادة منها.` : "";
  return `مرحباً ${customerName}،\n${greeting} في ${shopName}!${pointsLine}\nيسرّنا تقديم عرض خصم ${discountPct}% على طلبكم القادم.\nنتشرف بخدمتكم في أي وقت.`;
}

/* -------------------------------------------------------------------------- */
/* 4. Unified Printable/PDF & WhatsApp Account Statements                     */
/* -------------------------------------------------------------------------- */

export interface StatementSummaryInput {
  partyType: "customer" | "supplier" | "rep";
  partyName: string;
  shopName: string;
  asOfDate: string;
  currency?: string;
  metrics: Array<{ label: string; value: string }>;
  closingBalanceLabel: string;
  closingBalanceValue: string;
  note?: string | undefined;
}

export function buildUnifiedStatementWhatsAppText(input: StatementSummaryInput): string {
  const titleMap = {
    customer: "كشف حساب عميل",
    supplier: "كشف حساب مورد",
    rep: "ملخص حساب مندوب",
  } as const;
  const lines = [
    `*${titleMap[input.partyType]} — ${input.shopName}*`,
    `الطرف: ${input.partyName}`,
    `التاريخ: ${input.asOfDate}`,
    "──────────────",
    ...input.metrics.map((m) => `${m.label}: ${m.value}`),
    "──────────────",
    `*${input.closingBalanceLabel}: ${input.closingBalanceValue}*`,
  ];
  if (input.note) lines.push("", input.note);
  return lines.join("\n");
}

export function buildUnifiedStatementHtml(input: StatementSummaryInput): string {
  const titleMap = {
    customer: "كشف حساب عميل",
    supplier: "كشف حساب مورد",
    rep: "ملخص حساب مندوب",
  } as const;
  const rowsHtml = input.metrics
    .map(
      (m) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;color:#374151;font-size:13px;">${escapeHtmlText(m.label)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:left;font-weight:600;direction:ltr;font-size:13px;">${escapeHtmlText(m.value)}</td>
      </tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtmlText(titleMap[input.partyType])} - ${escapeHtmlText(input.partyName)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif; color: #111827; margin: 0; padding: 24px; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a5f; padding-bottom: 14px; margin-bottom: 20px; }
    .title { font-size: 20px; font-weight: 800; color: #1e3a5f; margin: 0 0 4px; }
    .sub { font-size: 12px; color: #6b7280; margin: 0; }
    .meta { text-align: left; font-size: 12px; color: #374151; }
    .party-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    th { background: #f1f5f9; padding: 10px 12px; text-align: right; font-size: 12px; color: #475569; border-bottom: 1px solid #cbd5e1; }
    .closing { display: flex; justify-content: space-between; align-items: center; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px; padding: 14px 18px; font-size: 16px; font-weight: 800; color: #1e3a5f; }
    .footer { margin-top: 28px; display: flex; justify-content: space-between; font-size: 11px; color: #6b7280; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">${escapeHtmlText(input.shopName)}</h1>
      <p class="sub">${escapeHtmlText(titleMap[input.partyType])}</p>
    </div>
    <div class="meta">
      <div>تاريخ الإصدار: <strong>${escapeHtmlText(input.asOfDate)}</strong></div>
      ${input.currency ? `<div>العملة: <strong>${escapeHtmlText(input.currency)}</strong></div>` : ""}
    </div>
  </div>
  <div class="party-box">
    <div style="font-size:12px;color:#64748b;">الطرف</div>
    <div style="font-size:16px;font-weight:700;margin-top:2px;">${escapeHtmlText(input.partyName)}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>البيان</th>
        <th style="text-align:left;">القيمة</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="closing">
    <span>${escapeHtmlText(input.closingBalanceLabel)}</span>
    <span dir="ltr">${escapeHtmlText(input.closingBalanceValue)}</span>
  </div>
  ${input.note ? `<p style="margin-top:16px;font-size:12px;color:#475569;">ملاحظة: ${escapeHtmlText(input.note)}</p>` : ""}
  <div class="footer">
    <span>توقيع المحاسب / الإدارة</span>
    <span>توقيع الطرف المستلم</span>
  </div>
</body>
</html>`;
}

/* -------------------------------------------------------------------------- */
/* 5. Consolidated Multi-Branch P&L Dashboard                                 */
/* -------------------------------------------------------------------------- */

export interface BranchInput {
  id: string;
  name: string;
  code?: string | null | undefined;
}

export interface WarehouseBranchInput {
  id: string;
  branch_id?: string | null | undefined;
}

export interface BranchInvoiceInput {
  id: string;
  branch_id?: string | null | undefined;
  warehouse_id?: string | null | undefined;
  total_yer: number;
  status: string;
}

export interface BranchSalesItemInput {
  id: string;
  invoice_id: string;
  product_id: string;
  quantity: number;
}

export interface BranchReturnInput {
  branch_id?: string | null | undefined;
  warehouse_id?: string | null | undefined;
  total_yer: number;
  status: string;
}

export interface BranchExpenseInput {
  branch_id?: string | null | undefined;
  amount: number;
  exchange_rate_to_yer?: number | null | undefined;
}

export interface BranchPnlRow {
  branchId: string;
  branchName: string;
  invoiceCount: number;
  grossSales: number;
  returns: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expenses: number;
  netProfit: number;
  netMarginPct: number;
}

export function computeBranchPnl(
  branches: readonly BranchInput[],
  warehouses: readonly WarehouseBranchInput[],
  invoices: readonly BranchInvoiceInput[],
  salesItems: readonly BranchSalesItemInput[],
  lineUnitCostById: ReadonlyMap<string, number>,
  productCostById: ReadonlyMap<string, number>,
  returns: readonly BranchReturnInput[],
  expenses: readonly BranchExpenseInput[],
): { rows: BranchPnlRow[]; totals: BranchPnlRow } {
  const whToBranch = new Map<string, string>();
  for (const w of warehouses) {
    if (w.branch_id) whToBranch.set(w.id, w.branch_id);
  }

  const branchNameMap = new Map<string, string>();
  for (const b of branches) {
    branchNameMap.set(b.id, b.name);
  }

  const buckets = new Map<string, BranchPnlRow>();
  const ensure = (branchId: string): BranchPnlRow => {
    let row = buckets.get(branchId);
    if (!row) {
      row = {
        branchId,
        branchName:
          branchId === "unassigned"
            ? "غير مربوط بفرع"
            : (branchNameMap.get(branchId) ?? "فرع غير معروف"),
        invoiceCount: 0,
        grossSales: 0,
        returns: 0,
        netSales: 0,
        cogs: 0,
        grossProfit: 0,
        grossMarginPct: 0,
        expenses: 0,
        netProfit: 0,
        netMarginPct: 0,
      };
      buckets.set(branchId, row);
    }
    return row;
  };

  for (const b of branches) ensure(b.id);

  const invoiceBranchMap = new Map<string, string>();
  for (const inv of invoices) {
    if (inv.status !== "posted") continue;
    const branchId =
      inv.branch_id ||
      (inv.warehouse_id ? whToBranch.get(inv.warehouse_id) : undefined) ||
      "unassigned";
    invoiceBranchMap.set(inv.id, branchId);
    const row = ensure(branchId);
    row.invoiceCount += 1;
    row.grossSales += Number(inv.total_yer) || 0;
  }

  for (const item of salesItems) {
    const branchId = invoiceBranchMap.get(item.invoice_id);
    if (!branchId) continue;
    const unitCost = lineUnitCostById.get(item.id) ?? productCostById.get(item.product_id) ?? 0;
    const row = ensure(branchId);
    row.cogs += (Number(item.quantity) || 0) * Math.max(0, Number(unitCost) || 0);
  }

  for (const ret of returns) {
    if (ret.status !== "posted") continue;
    const branchId =
      ret.branch_id ||
      (ret.warehouse_id ? whToBranch.get(ret.warehouse_id) : undefined) ||
      "unassigned";
    const row = ensure(branchId);
    row.returns += Number(ret.total_yer) || 0;
  }

  for (const exp of expenses) {
    const branchId = exp.branch_id || "unassigned";
    const rate = Number(exp.exchange_rate_to_yer) || 1;
    const row = ensure(branchId);
    row.expenses += (Number(exp.amount) || 0) * rate;
  }

  const finalize = (r: BranchPnlRow): BranchPnlRow => {
    const netSales = r.grossSales - r.returns;
    const grossProfit = netSales - r.cogs;
    const netProfit = grossProfit - r.expenses;
    return {
      ...r,
      grossSales: Math.round(r.grossSales * 100) / 100,
      returns: Math.round(r.returns * 100) / 100,
      netSales: Math.round(netSales * 100) / 100,
      cogs: Math.round(r.cogs * 100) / 100,
      grossProfit: Math.round(grossProfit * 100) / 100,
      grossMarginPct: netSales > 0 ? Math.round((grossProfit / netSales) * 1000) / 10 : 0,
      expenses: Math.round(r.expenses * 100) / 100,
      netProfit: Math.round(netProfit * 100) / 100,
      netMarginPct: netSales > 0 ? Math.round((netProfit / netSales) * 1000) / 10 : 0,
    };
  };

  const rows = Array.from(buckets.values())
    .map(finalize)
    .filter(
      (r) => r.branchId !== "unassigned" || r.invoiceCount > 0 || r.expenses > 0 || r.returns > 0,
    )
    .sort((a, b) => b.netSales - a.netSales);

  const rawTotal = rows.reduce<BranchPnlRow>(
    (acc, r) => ({
      ...acc,
      invoiceCount: acc.invoiceCount + r.invoiceCount,
      grossSales: acc.grossSales + r.grossSales,
      returns: acc.returns + r.returns,
      cogs: acc.cogs + r.cogs,
      expenses: acc.expenses + r.expenses,
    }),
    {
      branchId: "all",
      branchName: "الإجمالي الموحّد",
      invoiceCount: 0,
      grossSales: 0,
      returns: 0,
      netSales: 0,
      cogs: 0,
      grossProfit: 0,
      grossMarginPct: 0,
      expenses: 0,
      netProfit: 0,
      netMarginPct: 0,
    },
  );

  return { rows, totals: finalize(rawTotal) };
}
