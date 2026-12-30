import { formatMoney } from "@/lib/money";

export type PaymentBucket = "cash" | "credit" | "transfer" | "card" | "wallet" | "other";

export interface DailyInvoiceInput {
  total_yer: number;
  paid_amount?: number | null;
  exchange_rate_to_yer?: number | null;
  payment_method?: string | null;
  status?: string | null;
}

export interface DailyReturnInput {
  total_yer: number;
  status?: string | null;
}

export interface DailyExpenseInput {
  amount: number;
  rate_to_yer?: number | null;
}

export interface DailyVoucherInput {
  kind: string;
  amount: number;
  exchange_rate_to_yer?: number | null;
  status?: string | null;
}

export interface DailyCashTxInput {
  amount: number;
  rate_to_yer?: number | null;
  affects_drawer?: boolean | null;
}

export interface EndOfDaySummary {
  invoiceCount: number;
  grossSalesYer: number;
  cashSalesYer: number;
  creditSalesYer: number;
  transferSalesYer: number;
  cardSalesYer: number;
  walletSalesYer: number;
  otherSalesYer: number;
  returnCount: number;
  returnsYer: number;
  netSalesYer: number;
  expenseCount: number;
  expensesYer: number;
  receiptVouchersYer: number;
  paymentVouchersYer: number;
  netDrawerYer: number;
}

export function classifyPaymentMethod(method?: string | null): PaymentBucket {
  const m = (method ?? "").trim().toLowerCase();
  if (!m) return "cash";
  if (m.includes("آجل") || m.includes("اجل") || m.includes("دين") || m.includes("credit")) {
    return "credit";
  }
  if (m.includes("محفظ") || m.includes("wallet") || m.includes("جيب") || m.includes("كاش")) {
    if (m.includes("نقد")) return "cash";
    return "wallet";
  }
  if (m.includes("بطاق") || m.includes("شبك") || m.includes("card") || m.includes("pos")) {
    return "card";
  }
  if (m.includes("تحويل") || m.includes("بنك") || m.includes("transfer") || m.includes("bank")) {
    return "transfer";
  }
  if (m.includes("نقد") || m.includes("cash") || m.includes("سعودي") || m.includes("دولار")) {
    return "cash";
  }
  return "other";
}

function safeYer(amount: number, rate?: number | null): number {
  const a = Number(amount);
  const r = Number(rate ?? 1);
  if (!Number.isFinite(a)) return 0;
  return a * (Number.isFinite(r) && r > 0 ? r : 1);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeEndOfDaySummary(input: {
  invoices: DailyInvoiceInput[];
  returns: DailyReturnInput[];
  expenses: DailyExpenseInput[];
  vouchers: DailyVoucherInput[];
  cashTransactions?: DailyCashTxInput[];
}): EndOfDaySummary {
  const summary: EndOfDaySummary = {
    invoiceCount: 0,
    grossSalesYer: 0,
    cashSalesYer: 0,
    creditSalesYer: 0,
    transferSalesYer: 0,
    cardSalesYer: 0,
    walletSalesYer: 0,
    otherSalesYer: 0,
    returnCount: 0,
    returnsYer: 0,
    netSalesYer: 0,
    expenseCount: 0,
    expensesYer: 0,
    receiptVouchersYer: 0,
    paymentVouchersYer: 0,
    netDrawerYer: 0,
  };

  for (const inv of input.invoices) {
    if (inv.status && inv.status !== "posted") continue;
    const total = Number(inv.total_yer) || 0;
    summary.invoiceCount += 1;
    summary.grossSalesYer += total;
    const bucket = classifyPaymentMethod(inv.payment_method);
    if (bucket === "cash") summary.cashSalesYer += total;
    else if (bucket === "credit") summary.creditSalesYer += total;
    else if (bucket === "transfer") summary.transferSalesYer += total;
    else if (bucket === "card") summary.cardSalesYer += total;
    else if (bucket === "wallet") summary.walletSalesYer += total;
    else summary.otherSalesYer += total;
  }

  for (const ret of input.returns) {
    if (ret.status && ret.status !== "posted") continue;
    summary.returnCount += 1;
    summary.returnsYer += Number(ret.total_yer) || 0;
  }

  for (const exp of input.expenses) {
    summary.expenseCount += 1;
    summary.expensesYer += Number(exp.amount) || 0;
  }

  for (const v of input.vouchers) {
    if (v.status && v.status !== "posted") continue;
    const yer = safeYer(v.amount, v.exchange_rate_to_yer);
    if (v.kind === "receipt") summary.receiptVouchersYer += yer;
    else if (v.kind === "payment") summary.paymentVouchersYer += yer;
  }

  summary.grossSalesYer = round2(summary.grossSalesYer);
  summary.cashSalesYer = round2(summary.cashSalesYer);
  summary.creditSalesYer = round2(summary.creditSalesYer);
  summary.transferSalesYer = round2(summary.transferSalesYer);
  summary.cardSalesYer = round2(summary.cardSalesYer);
  summary.walletSalesYer = round2(summary.walletSalesYer);
  summary.otherSalesYer = round2(summary.otherSalesYer);
  summary.returnsYer = round2(summary.returnsYer);
  summary.expensesYer = round2(summary.expensesYer);
  summary.receiptVouchersYer = round2(summary.receiptVouchersYer);
  summary.paymentVouchersYer = round2(summary.paymentVouchersYer);
  summary.netSalesYer = round2(summary.grossSalesYer - summary.returnsYer);

  if (input.cashTransactions && input.cashTransactions.length > 0) {
    summary.netDrawerYer = round2(
      input.cashTransactions
        .filter((tx) => tx.affects_drawer !== false)
        .reduce((sum, tx) => sum + safeYer(tx.amount, tx.rate_to_yer), 0),
    );
  } else {
    summary.netDrawerYer = round2(
      summary.cashSalesYer +
        summary.receiptVouchersYer -
        summary.paymentVouchersYer -
        summary.expensesYer -
        summary.returnsYer,
    );
  }

  return summary;
}

export function buildEndOfDayWhatsAppText(
  summary: EndOfDaySummary,
  meta: { date: string; shopName: string },
): string {
  const lines = [
    `*ملخص إقفال اليوم — ${meta.shopName}*`,
    `التاريخ: ${meta.date}`,
    `━━━━━━━━━━━━━━━━━━`,
    `*المبيعات (${summary.invoiceCount} فاتورة):* ${formatMoney(summary.grossSalesYer)} ر.ي`,
    `• نقدي: ${formatMoney(summary.cashSalesYer)} ر.ي`,
    `• آجل: ${formatMoney(summary.creditSalesYer)} ر.ي`,
    `• تحويل بنكي: ${formatMoney(summary.transferSalesYer)} ر.ي`,
    `• بطاقة / شبكة: ${formatMoney(summary.cardSalesYer)} ر.ي`,
    `• محافظ إلكترونية: ${formatMoney(summary.walletSalesYer)} ر.ي`,
    ...(summary.otherSalesYer > 0 ? [`• أخرى: ${formatMoney(summary.otherSalesYer)} ر.ي`] : []),
    `━━━━━━━━━━━━━━━━━━`,
    `المرتجعات (${summary.returnCount}): -${formatMoney(summary.returnsYer)} ر.ي`,
    `صافي المبيعات: ${formatMoney(summary.netSalesYer)} ر.ي`,
    `سندات القبض: +${formatMoney(summary.receiptVouchersYer)} ر.ي`,
    `سندات الصرف: -${formatMoney(summary.paymentVouchersYer)} ر.ي`,
    `المصروفات (${summary.expenseCount}): -${formatMoney(summary.expensesYer)} ر.ي`,
    `━━━━━━━━━━━━━━━━━━`,
    `*صافي حركة الصندوق:* ${formatMoney(summary.netDrawerYer)} ر.ي`,
  ];
  return lines.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildEndOfDayPrintHtml(
  summary: EndOfDaySummary,
  meta: { date: string; shopName: string },
): string {
  const rows = [
    ["إجمالي المبيعات (" + summary.invoiceCount + " فاتورة)", formatMoney(summary.grossSalesYer)],
    ["مبيعات نقدية", formatMoney(summary.cashSalesYer)],
    ["مبيعات آجلة", formatMoney(summary.creditSalesYer)],
    ["تحويل بنكي", formatMoney(summary.transferSalesYer)],
    ["بطاقة / شبكة", formatMoney(summary.cardSalesYer)],
    ["محافظ إلكترونية", formatMoney(summary.walletSalesYer)],
    ["المرتجعات (" + summary.returnCount + ")", `-${formatMoney(summary.returnsYer)}`],
    ["صافي المبيعات", formatMoney(summary.netSalesYer)],
    ["سندات القبض", `+${formatMoney(summary.receiptVouchersYer)}`],
    ["سندات الصرف", `-${formatMoney(summary.paymentVouchersYer)}`],
    ["المصروفات (" + summary.expenseCount + ")", `-${formatMoney(summary.expensesYer)}`],
    ["صافي حركة الصندوق", formatMoney(summary.netDrawerYer)],
  ];
  const bodyRows = rows
    .map(
      ([label, value], i) =>
        `<tr class="${i === 7 || i === rows.length - 1 ? "total" : ""}"><td>${escapeHtml(label ?? "")}</td><td class="num">${escapeHtml(value ?? "")} ر.ي</td></tr>`,
    )
    .join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملخص إقفال اليوم</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111;max-width:680px;margin:0 auto}
h1{font-size:20px;margin:0 0 4px}
.meta{color:#555;font-size:13px;margin-bottom:18px}
table{width:100%;border-collapse:collapse;font-size:14px}
td{padding:9px 10px;border-bottom:1px solid #e2e8f0}
td.num{text-align:left;font-variant-numeric:tabular-nums;font-weight:600;direction:ltr}
tr.total td{background:#f1f5f9;font-weight:700;border-top:2px solid #94a3b8}
@media print{body{padding:8px}}
</style></head><body>
<h1>${escapeHtml(meta.shopName)} — ملخص إقفال اليوم</h1>
<div class="meta">التاريخ: ${escapeHtml(meta.date)}</div>
<table><tbody>${bodyRows}</tbody></table>
</body></html>`;
}

// ---------------------------------------------------------------------------
// 2. Daily Debt Collection & Follow-Up
// ---------------------------------------------------------------------------

export interface DebtCustomerInput {
  id: string;
  name: string;
  phone: string;
  balance: number;
  credit_limit: number;
  customer_type: "cash" | "credit" | "wholesale";
  created_at: string;
  last_sale_at?: string | null;
}

export interface DebtCustomerEntry<T extends DebtCustomerInput = DebtCustomerInput> {
  customer: T;
  overLimit: boolean;
  overdue: boolean;
  daysSinceLastPayment: number | null;
  lastActivityAt: string | null;
}

export function classifyDebtCustomers<T extends DebtCustomerInput>(
  customers: T[],
  lastReceiptAtByCustomer: Map<string, string>,
  nowMs: number = Date.now(),
  overdueDaysThreshold = 30,
): DebtCustomerEntry<T>[] {
  const entries: DebtCustomerEntry<T>[] = [];
  for (const customer of customers) {
    if (Number(customer.balance) <= 0) continue;
    const overLimit =
      Number(customer.credit_limit) > 0 && Number(customer.balance) > Number(customer.credit_limit);
    const lastReceipt = lastReceiptAtByCustomer.get(customer.id) ?? null;
    const refDate = lastReceipt ?? customer.last_sale_at ?? customer.created_at;
    const parsedMs = refDate ? Date.parse(refDate) : NaN;
    const daysSinceLastPayment = Number.isFinite(parsedMs)
      ? Math.max(0, Math.floor((nowMs - parsedMs) / 86400000))
      : null;
    const overdue = daysSinceLastPayment !== null && daysSinceLastPayment >= overdueDaysThreshold;
    entries.push({
      customer,
      overLimit,
      overdue,
      daysSinceLastPayment,
      lastActivityAt: refDate || null,
    });
  }
  return entries.sort((a, b) => {
    if (a.overLimit !== b.overLimit) return a.overLimit ? -1 : 1;
    return Number(b.customer.balance) - Number(a.customer.balance);
  });
}

export function buildDebtReminderText(
  customer: Pick<DebtCustomerInput, "name" | "balance">,
  shopName: string,
  daysSinceLastPayment?: number | null,
): string {
  const idleNote =
    daysSinceLastPayment && daysSinceLastPayment >= 30
      ? ` (لم يُسجَّل سداد منذ ${daysSinceLastPayment} يوماً)`
      : "";
  return `تحية طيبة أستاذ/ة ${customer.name}،\nنأمل أن تكونوا بخير. نود تذكيركم بلطف بأن الرصيد المستحق على حسابكم لدى ${shopName} هو ${formatMoney(Number(customer.balance))} ر.ي${idleNote}.\nنسعد بتواصلكم لترتيب السداد أو لأي استفسار. شكراً لتعاملكم الكريم.`;
}

// ---------------------------------------------------------------------------
// 3. Recurring / Quick Expense Templates
// ---------------------------------------------------------------------------

export interface ExpenseTemplate {
  id: string;
  title: string;
  expenseType: "daily" | "monthly" | "recurring" | "operational";
  category: string;
  amount: number;
  paymentMethod: string;
  description: string;
}

const EXPENSE_TEMPLATES_KEY_PREFIX = "erp_expense_templates_v1";

export const DEFAULT_EXPENSE_TEMPLATES: ExpenseTemplate[] = [
  {
    id: "tpl-rent",
    title: "إيجار المحل",
    expenseType: "monthly",
    category: "rent",
    amount: 0,
    paymentMethod: "تحويل بنكي",
    description: "إيجار المحل الشهري",
  },
  {
    id: "tpl-utilities",
    title: "كهرباء ومياه",
    expenseType: "monthly",
    category: "utilities",
    amount: 0,
    paymentMethod: "نقدي",
    description: "فاتورة الكهرباء والمياه",
  },
  {
    id: "tpl-salaries",
    title: "رواتب الموظفين",
    expenseType: "monthly",
    category: "salaries",
    amount: 0,
    paymentMethod: "نقدي",
    description: "صرف رواتب الموظفين",
  },
  {
    id: "tpl-transport",
    title: "نقل ومواصلات",
    expenseType: "daily",
    category: "transport",
    amount: 0,
    paymentMethod: "نقدي",
    description: "مصاريف نقل وتوصيل يومية",
  },
  {
    id: "tpl-hospitality",
    title: "ضيافة ونظافة",
    expenseType: "daily",
    category: "other",
    amount: 0,
    paymentMethod: "نقدي",
    description: "مصاريف ضيافة ومواد نظافة",
  },
  {
    id: "tpl-internet",
    title: "إنترنت واتصالات",
    expenseType: "recurring",
    category: "utilities",
    amount: 0,
    paymentMethod: "محفظة إلكترونية",
    description: "باقة الإنترنت والاتصالات",
  },
];

function expenseTemplatesKey(userId?: string): string {
  return `${EXPENSE_TEMPLATES_KEY_PREFIX}:${userId || "anon"}`;
}

export function readExpenseTemplates(userId?: string): ExpenseTemplate[] {
  if (typeof localStorage === "undefined") return DEFAULT_EXPENSE_TEMPLATES;
  try {
    const raw = localStorage.getItem(expenseTemplatesKey(userId));
    if (!raw) return DEFAULT_EXPENSE_TEMPLATES;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_EXPENSE_TEMPLATES;
    return parsed.filter(
      (item): item is ExpenseTemplate =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as ExpenseTemplate).id === "string" &&
        typeof (item as ExpenseTemplate).title === "string",
    );
  } catch {
    return DEFAULT_EXPENSE_TEMPLATES;
  }
}

export function writeExpenseTemplates(userId: string | undefined, templates: ExpenseTemplate[]) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(expenseTemplatesKey(userId), JSON.stringify(templates));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

// ---------------------------------------------------------------------------
// 4. Low-Stock / Reorders Grouped Purchase Order
// ---------------------------------------------------------------------------

export interface ReorderItemForPo {
  id: string;
  product_id: string;
  warehouse_id: string;
  quantity: number;
}

export interface ProductSupplierLink {
  product_id: string;
  supplier_id: string;
  last_cost: number;
  is_primary: boolean;
}

export interface SupplierRef {
  id: string;
  name: string;
  phone?: string | null;
}

export interface ProductRef {
  id: string;
  name: string;
  cost: number;
  unit?: string | null;
}

export interface GroupedPoLine {
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitCost: number;
  reorderIds: string[];
}

export interface GroupedSupplierOrder {
  supplierId: string | null;
  supplierName: string;
  supplierPhone: string;
  lines: GroupedPoLine[];
  totalCost: number;
}

export function groupReordersBySupplier(
  reorders: ReorderItemForPo[],
  productSuppliers: ProductSupplierLink[],
  suppliers: SupplierRef[],
  products: ProductRef[],
): GroupedSupplierOrder[] {
  const supplierById = new Map(suppliers.map((s) => [s.id, s]));
  const productById = new Map(products.map((p) => [p.id, p]));
  const linkByProduct = new Map<string, ProductSupplierLink>();

  for (const link of productSuppliers) {
    if (!supplierById.has(link.supplier_id)) continue;
    const current = linkByProduct.get(link.product_id);
    if (!current || (link.is_primary && !current.is_primary)) {
      linkByProduct.set(link.product_id, link);
    }
  }

  const groups = new Map<string, GroupedSupplierOrder>();
  for (const row of reorders) {
    const product = productById.get(row.product_id);
    if (!product) continue;
    const link = linkByProduct.get(row.product_id);
    const key = link ? link.supplier_id : "__unassigned__";
    const supplier = link ? supplierById.get(link.supplier_id) : undefined;
    const existingGroup = groups.get(key) ?? {
      supplierId: supplier?.id ?? null,
      supplierName: supplier?.name ?? "بدون مورد محدد",
      supplierPhone: supplier?.phone ?? "",
      lines: [],
      totalCost: 0,
    };

    const unitCost =
      link && Number(link.last_cost) > 0 ? Number(link.last_cost) : Number(product.cost) || 0;
    const qty = Math.max(1, Number(row.quantity) || 1);
    const existingLine = existingGroup.lines.find((line) => line.productId === row.product_id);
    if (existingLine) {
      existingLine.quantity = round2(existingLine.quantity + qty);
      existingLine.reorderIds.push(row.id);
    } else {
      existingGroup.lines.push({
        productId: row.product_id,
        productName: product.name,
        unit: product.unit ?? "قطعة",
        quantity: round2(qty),
        unitCost: round2(unitCost),
        reorderIds: [row.id],
      });
    }
    groups.set(key, existingGroup);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      totalCost: round2(group.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0)),
    }))
    .sort((a, b) => {
      if ((a.supplierId === null) !== (b.supplierId === null))
        return a.supplierId === null ? 1 : -1;
      return b.totalCost - a.totalCost;
    });
}

export function buildSupplierOrderWhatsAppText(
  group: GroupedSupplierOrder,
  meta: { shopName: string; warehouseName?: string },
): string {
  const header = [
    `*طلب توريد / أمر شراء — ${meta.shopName}*`,
    `المورد: ${group.supplierName}`,
    ...(meta.warehouseName ? [`المستودع المستلم: ${meta.warehouseName}`] : []),
    `━━━━━━━━━━━━━━━━━━`,
  ];
  const lines = group.lines.map(
    (line, idx) => `${idx + 1}. ${line.productName} — الكمية: ${line.quantity} ${line.unit}`,
  );
  const footer = [
    `━━━━━━━━━━━━━━━━━━`,
    `إجمالي عدد الأصناف: ${group.lines.length}`,
    `التكلفة التقديرية: ${formatMoney(group.totalCost)} ر.ي`,
    `نرجو تأكيد التوفر وموعد التسليم.`,
  ];
  return [...header, ...lines, ...footer].join("\n");
}

// ---------------------------------------------------------------------------
// 5. Stagnant & Expiring Radar
// ---------------------------------------------------------------------------

export function computeDiscountedPrice(price: number, discountPct: number): number {
  const p = Number(price) || 0;
  const d = Math.max(0, Math.min(90, Number(discountPct) || 0));
  return round2(p * (1 - d / 100));
}

export function estimateStockValueAtRisk(
  products: Array<{ id: string; cost: number; price: number }>,
  getQty: (id: string) => number,
): { costValue: number; retailValue: number; units: number } {
  let costValue = 0;
  let retailValue = 0;
  let units = 0;
  for (const p of products) {
    const q = Math.max(0, Number(getQty(p.id)) || 0);
    units += q;
    costValue += q * (Number(p.cost) || 0);
    retailValue += q * (Number(p.price) || 0);
  }
  return { costValue: round2(costValue), retailValue: round2(retailValue), units: round2(units) };
}

// ---------------------------------------------------------------------------
// 6. True Net Profit & Period Comparison
// ---------------------------------------------------------------------------

export interface PeriodProfitMetrics {
  grossSalesYer: number;
  returnsYer: number;
  netSalesYer: number;
  cogsYer: number;
  grossProfitYer: number;
  grossMarginPct: number;
  expensesYer: number;
  netProfitYer: number;
  netMarginPct: number;
}

export function computePeriodProfitMetrics(input: {
  grossSalesYer: number;
  returnsYer: number;
  cogsYer: number;
  expensesYer: number;
}): PeriodProfitMetrics {
  const grossSalesYer = round2(Number(input.grossSalesYer) || 0);
  const returnsYer = round2(Number(input.returnsYer) || 0);
  const netSalesYer = round2(grossSalesYer - returnsYer);
  const cogsYer = round2(Number(input.cogsYer) || 0);
  const grossProfitYer = round2(netSalesYer - cogsYer);
  const expensesYer = round2(Number(input.expensesYer) || 0);
  const netProfitYer = round2(grossProfitYer - expensesYer);
  const grossMarginPct = netSalesYer > 0 ? round2((grossProfitYer / netSalesYer) * 100) : 0;
  const netMarginPct = netSalesYer > 0 ? round2((netProfitYer / netSalesYer) * 100) : 0;
  return {
    grossSalesYer,
    returnsYer,
    netSalesYer,
    cogsYer,
    grossProfitYer,
    grossMarginPct,
    expensesYer,
    netProfitYer,
    netMarginPct,
  };
}

export interface MetricDelta {
  diff: number;
  pct: number | null;
}

export function computeDelta(current: number, previous: number): MetricDelta {
  const diff = round2(current - previous);
  if (previous === 0) return { diff, pct: current === 0 ? 0 : null };
  return { diff, pct: round2((diff / Math.abs(previous)) * 100) };
}

export interface PeriodProfitComparison {
  netSales: MetricDelta;
  grossProfit: MetricDelta;
  expenses: MetricDelta;
  netProfit: MetricDelta;
}

export function comparePeriodMetrics(
  current: PeriodProfitMetrics,
  previous: PeriodProfitMetrics,
): PeriodProfitComparison {
  return {
    netSales: computeDelta(current.netSalesYer, previous.netSalesYer),
    grossProfit: computeDelta(current.grossProfitYer, previous.grossProfitYer),
    expenses: computeDelta(current.expensesYer, previous.expensesYer),
    netProfit: computeDelta(current.netProfitYer, previous.netProfitYer),
  };
}

export interface LowMarginAlertProduct {
  id: string;
  name: string;
  cost: number;
  price: number;
  marginPct: number;
  belowCost: boolean;
}

export function findLowMarginProducts(
  products: Array<{ id: string; name: string; cost: number; price: number }>,
  minMarginPct = 10,
): LowMarginAlertProduct[] {
  const alerts: LowMarginAlertProduct[] = [];
  for (const p of products) {
    const cost = Number(p.cost) || 0;
    const price = Number(p.price) || 0;
    if (cost <= 0 || price <= 0) continue;
    const belowCost = price < cost;
    const marginPct = round2(((price - cost) / price) * 100);
    if (belowCost || marginPct < minMarginPct) {
      alerts.push({ id: p.id, name: p.name, cost, price, marginPct, belowCost });
    }
  }
  return alerts.sort((a, b) => a.marginPct - b.marginPct);
}

// ---------------------------------------------------------------------------
// 7. Quick Reconciliation Snapshot (Suppliers, Reps, Wallets)
// ---------------------------------------------------------------------------

export interface SupplierReconciliationRow {
  id: string;
  name: string;
  phone: string;
  purchasesTotal: number;
  returnsTotal: number;
  paymentsTotal: number;
  estimatedDue: number;
}

export function summarizeSupplierReconciliation(
  suppliers: Array<{ id: string; name: string; phone?: string | null }>,
  purchaseInvoices: Array<{ supplier?: string | null; total: number }>,
  supplierReturns: Array<{
    supplier_id?: string | null;
    total_cost: number;
    status?: string | null;
  }>,
  vouchers: Array<{
    supplier_id?: string | null;
    kind: string;
    amount: number;
    exchange_rate_to_yer?: number | null;
    status?: string | null;
  }>,
): SupplierReconciliationRow[] {
  const norm = (s?: string | null) => (s ?? "").trim().toLowerCase();
  return suppliers
    .map((sup) => {
      const targetName = norm(sup.name);
      const purchasesTotal = round2(
        purchaseInvoices
          .filter((inv) => norm(inv.supplier) === targetName && targetName.length > 0)
          .reduce((s, inv) => s + (Number(inv.total) || 0), 0),
      );
      const returnsTotal = round2(
        supplierReturns
          .filter((r) => r.supplier_id === sup.id && (!r.status || r.status === "posted"))
          .reduce((s, r) => s + (Number(r.total_cost) || 0), 0),
      );
      const paymentsTotal = round2(
        vouchers
          .filter(
            (v) =>
              v.supplier_id === sup.id &&
              v.kind === "payment" &&
              (!v.status || v.status === "posted"),
          )
          .reduce((s, v) => s + safeYer(v.amount, v.exchange_rate_to_yer), 0),
      );
      return {
        id: sup.id,
        name: sup.name,
        phone: sup.phone ?? "",
        purchasesTotal,
        returnsTotal,
        paymentsTotal,
        estimatedDue: round2(purchasesTotal - returnsTotal - paymentsTotal),
      };
    })
    .filter(
      (row) =>
        row.purchasesTotal > 0 ||
        row.returnsTotal > 0 ||
        row.paymentsTotal > 0 ||
        row.estimatedDue !== 0,
    )
    .sort((a, b) => Math.abs(b.estimatedDue) - Math.abs(a.estimatedDue));
}

export interface RepReconciliationRow {
  id: string;
  name: string;
  phone: string;
  invoiceCount: number;
  salesTotal: number;
  collectedTotal: number;
  paidCommissions: number;
  unpaidCommissions: number;
}

export function summarizeRepReconciliation(
  reps: Array<{ id: string; name: string; phone?: string | null }>,
  invoices: Array<{
    sales_rep_id?: string | null;
    total_yer: number;
    paid_amount?: number | null;
    exchange_rate_to_yer?: number | null;
    status?: string | null;
  }>,
  commissions: Array<{ rep_id: string; commission_amount: number; paid: boolean }>,
): RepReconciliationRow[] {
  return reps
    .map((rep) => {
      const repInvoices = invoices.filter(
        (inv) => inv.sales_rep_id === rep.id && (!inv.status || inv.status === "posted"),
      );
      const repComms = commissions.filter((c) => c.rep_id === rep.id);
      return {
        id: rep.id,
        name: rep.name,
        phone: rep.phone ?? "",
        invoiceCount: repInvoices.length,
        salesTotal: round2(repInvoices.reduce((s, inv) => s + (Number(inv.total_yer) || 0), 0)),
        collectedTotal: round2(
          repInvoices.reduce(
            (s, inv) => s + safeYer(Number(inv.paid_amount) || 0, inv.exchange_rate_to_yer),
            0,
          ),
        ),
        paidCommissions: round2(
          repComms
            .filter((c) => c.paid)
            .reduce((s, c) => s + (Number(c.commission_amount) || 0), 0),
        ),
        unpaidCommissions: round2(
          repComms
            .filter((c) => !c.paid)
            .reduce((s, c) => s + (Number(c.commission_amount) || 0), 0),
        ),
      };
    })
    .sort((a, b) => b.salesTotal - a.salesTotal);
}

// ---------------------------------------------------------------------------
// 8. Periodic Closing Checklist (Daily / Weekly / Monthly)
// ---------------------------------------------------------------------------

export type ChecklistCadence = "daily" | "weekly" | "monthly";

export interface ClosingChecklistContext {
  cashClosedToday: boolean;
  hasOpenShift: boolean;
  pendingOfflineOps: number;
  lowStockCount: number;
  expiringSoonCount: number;
  pendingReordersCount: number;
  daysSinceLastBackup: number | null;
}

export interface ClosingChecklistItem {
  id: string;
  cadence: ChecklistCadence;
  title: string;
  hint: string;
  to: string;
  autoChecked: boolean | null;
  statusLabel?: string;
}

const CHECKLIST_TICKS_PREFIX = "erp_closing_checklist_v1";

export function checklistPeriodKey(cadence: ChecklistCadence, dateISO: string): string {
  if (cadence === "daily") return dateISO;
  if (cadence === "monthly") return dateISO.slice(0, 7);
  // Weekly key based on ISO week start (Monday)
  const d = new Date(`${dateISO}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateISO;
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - day + 1);
  return `W-${d.toISOString().slice(0, 10)}`;
}

export function readChecklistTicks(
  userId: string | undefined,
  cadence: ChecklistCadence,
  dateISO: string,
): Record<string, boolean> {
  if (typeof localStorage === "undefined") return {};
  try {
    const key = `${CHECKLIST_TICKS_PREFIX}:${userId || "anon"}:${cadence}:${checklistPeriodKey(cadence, dateISO)}`;
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function writeChecklistTicks(
  userId: string | undefined,
  cadence: ChecklistCadence,
  dateISO: string,
  ticks: Record<string, boolean>,
): void {
  if (typeof localStorage === "undefined") return;
  try {
    const key = `${CHECKLIST_TICKS_PREFIX}:${userId || "anon"}:${cadence}:${checklistPeriodKey(cadence, dateISO)}`;
    localStorage.setItem(key, JSON.stringify(ticks));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function buildClosingChecklistItems(ctx: ClosingChecklistContext): ClosingChecklistItem[] {
  return [
    // Daily
    {
      id: "daily-cash-close",
      cadence: "daily",
      title: "إقفال الصندوق اليومي ومطابقة النقد",
      hint: "مطابقة الفعلي بالمتوقع وإصدار ملخص الإقفال اليومي",
      to: "/cash",
      autoChecked: ctx.cashClosedToday,
      statusLabel: ctx.cashClosedToday ? "مُقفل اليوم" : "بانتظار الإقفال",
    },
    {
      id: "daily-shift-handover",
      cadence: "daily",
      title: "إغلاق أو تسليم الوردية المفتوحة",
      hint: "التأكد من تسليم الدرج بين المستلمين بدون فروقات",
      to: "/cash",
      autoChecked: !ctx.hasOpenShift,
      statusLabel: ctx.hasOpenShift ? "توجد وردية مفتوحة" : "لا توجد وردية معلّقة",
    },
    {
      id: "daily-offline-sync",
      cadence: "daily",
      title: "مزامنة جميع العمليات المحفوظة محلياً",
      hint: "التحقق من عدم بقاء فواتير أو سندات في طابور الانتظار",
      to: "/sync",
      autoChecked: ctx.pendingOfflineOps === 0,
      statusLabel:
        ctx.pendingOfflineOps === 0 ? "متزامن بالكامل" : `${ctx.pendingOfflineOps} عملية معلّقة`,
    },
    {
      id: "daily-expenses-review",
      cadence: "daily",
      title: "تسجيل ومراجعة مصروفات اليوم",
      hint: "إدخال أي مصروف يومي أو نثريات خرجت من الصندوق",
      to: "/expenses",
      autoChecked: null,
    },
    {
      id: "daily-backup",
      cadence: "daily",
      title: "أخذ نسخة احتياطية حديثة",
      hint: "حفظ نسخة من البيانات السحابية قبل إغلاق اليوم",
      to: "/backup",
      autoChecked: ctx.daysSinceLastBackup !== null ? ctx.daysSinceLastBackup <= 1 : null,
      ...(ctx.daysSinceLastBackup !== null
        ? {
            statusLabel:
              ctx.daysSinceLastBackup === 0
                ? "تم اليوم"
                : `آخر نسخة منذ ${ctx.daysSinceLastBackup} يوم`,
          }
        : {}),
    },

    // Weekly
    {
      id: "weekly-debt-followup",
      cadence: "weekly",
      title: "متابعة وتحصيل الديون المتأخرة",
      hint: "مراجعة المتجاوزين للحد الائتماني وإرسال تذكيرات واتساب",
      to: "/customers",
      autoChecked: null,
    },
    {
      id: "weekly-low-stock",
      cadence: "weekly",
      title: "مراجعة النواقص وطلبات التوريد",
      hint: "تحويل الأصناف الناقصة إلى أوامر شراء مجمّعة حسب المورد",
      to: "/reorders",
      autoChecked: ctx.lowStockCount === 0 && ctx.pendingReordersCount === 0,
      statusLabel: `${ctx.lowStockCount} صنف ناقص · ${ctx.pendingReordersCount} طلب معلّق`,
    },
    {
      id: "weekly-expiry-radar",
      cadence: "weekly",
      title: "فحص الأصناف القريبة من الانتهاء والراكدة",
      hint: "عمل عروض خصم أو طباعة ملصقات تصفية أو تحويل بين الفروع",
      to: "/alerts",
      autoChecked: ctx.expiringSoonCount === 0,
      statusLabel:
        ctx.expiringSoonCount === 0 ? "لا توجد تنبيهات" : `${ctx.expiringSoonCount} صنف للمراجعة`,
    },

    // Monthly
    {
      id: "monthly-profit-report",
      cadence: "monthly",
      title: "مراجعة صافي الربح ومقارنته بالشهر السابق",
      hint: "تدقيق المبيعات والتكلفة والمصروفات والأصناف منخفضة الهامش",
      to: "/reports",
      autoChecked: null,
    },
    {
      id: "monthly-reconciliation",
      cadence: "monthly",
      title: "مطابقة كشوفات الموردين والمناديب والمحافظ",
      hint: "تصفية العمولات والمحافظ والتأكد من تطابق أرصدة الموردين",
      to: "/reports",
      autoChecked: null,
    },
    {
      id: "monthly-recurring-expenses",
      cadence: "monthly",
      title: "تسجيل المصروفات الشهرية الثابتة",
      hint: "الإيجار والرواتب والفواتير الدورية من القوالب الجاهزة",
      to: "/expenses",
      autoChecked: null,
    },
    {
      id: "monthly-stocktake",
      cadence: "monthly",
      title: "إجراء جرد دوري ومراجعة الفروقات",
      hint: "التحقق من الأصناف الأعلى قيمة أو الأكثر حركة",
      to: "/stocktake",
      autoChecked: null,
    },
  ];
}
