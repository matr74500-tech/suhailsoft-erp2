import { supabase } from "@/integrations/supabase/client";
import {
  enqueueRpc,
  enqueueRpcs,
  getRpcQueue,
  isTransientNetworkError,
} from "@/lib/offline/rpc-queue";

/**
 * Sales invoices are written only through the permission-checked database
 * operations (save draft, then post). Direct table writes are denied, so every
 * sales screen goes through these helpers.
 */

const PRICE_TIERS = [
  "price_special",
  "price_bulk",
  "price_wholesale",
  "price_half",
  "price",
] as const;

export type SaleLine = {
  productId: string;
  quantity: number;
  unitPriceYer: number;
  tier?: string | null;
  warehouseId?: string | null;
  unitName?: string | null;
  bonusQty?: number | null;
  lineDiscountYer?: number | null;
  lineTaxYer?: number | null;
  note?: string | null;
};

export type SaleDraftInput = {
  /** Existing draft to replace; omit for a new invoice. */
  id?: string | null;
  customerId: string | null;
  customerName: string | null;
  warehouseId: string;
  currencyCode?: string;
  paymentMethod: string;
  /** True when nothing is collected now (credit sale). */
  onCredit: boolean;
  affectsDrawer?: boolean;
  walletId?: string | undefined;
  /** Invoice-level discount, on top of any per-line discounts. */
  headerDiscountYer?: number;
  /** Invoice-level tax, on top of any per-line taxes. */
  headerTaxYer?: number;
  /** Cash actually received in YER; any amount above the total is additional income. */
  receivedAmountYer?: number | undefined;
  notes?: string;
  referenceNo?: string | null;
  salesRepId?: string | null;
  salesRepName?: string | null;
  dueDate?: string | null;
  lines: SaleLine[];
  documentDate?: string | null;
};

/**
 * Backward-compatible reader for legacy invoices where reference_no,
 * sales_rep_name, or due_date were appended to notes prior to migration 0061.
 */
export function extractInvoiceMetaFromNotes(notes?: string | null): {
  referenceNo: string;
  salesRepName: string;
  dueDate: string;
} {
  const text = notes ?? "";
  const refMatch = /مرجع:\s*([^·\n]+)/.exec(text);
  const repMatch = /المندوب:\s*([^·\n]+)/.exec(text);
  const dueMatch = /الاستحقاق:\s*(\d{4}-\d{2}-\d{2})/.exec(text);
  return {
    referenceNo: refMatch?.[1]?.trim() ?? "",
    salesRepName: repMatch?.[1]?.trim() ?? "",
    dueDate: dueMatch?.[1]?.trim() ?? "",
  };
}

let extendedDraftArgsSupported: boolean | null = null;

function isMissingExtendedRpcParams(message: string): boolean {
  return (
    /Could not find the function/i.test(message) ||
    /PGRST202/i.test(message) ||
    /_reference_no|_sales_rep_id|_sales_rep_name|_due_date/i.test(message)
  );
}

const num = (value: number | null | undefined) => (Number.isFinite(value) ? Number(value) : 0);

/** Percentage discount, rounded to the same precision as sales line amounts. */
export function saleLinePercentDiscount(
  price: number,
  quantity: number,
  percent: number | null | undefined,
): number {
  return Math.round(((price * quantity * num(percent)) / 100) * 100) / 100;
}

/** Line total as the database computes it: quantity x price - line discount + line tax. */
export function saleLineTotalYer(line: SaleLine): number {
  return Math.max(
    0,
    num(line.quantity) * num(line.unitPriceYer) - num(line.lineDiscountYer) + num(line.lineTaxYer),
  );
}

/** Invoice total as the database computes it: sum of lines - invoice discount + invoice tax. */
export function saleTotalYer(lines: SaleLine[], headerDiscountYer = 0, headerTaxYer = 0): number {
  const subtotal = lines.reduce((sum, line) => sum + saleLineTotalYer(line), 0);
  return Math.max(0, subtotal - num(headerDiscountYer) + num(headerTaxYer));
}

/** Amount collected now, in invoice currency; cash overpayment is retained as additional income. */
export function salePaidAmount(
  totalYer: number,
  rateToYer: number,
  onCredit: boolean,
  receivedAmountYer?: number,
): number {
  if (onCredit || !(rateToYer > 0)) return 0;
  if (receivedAmountYer !== undefined) {
    if (!Number.isFinite(receivedAmountYer) || receivedAmountYer < 0)
      throw new Error("تحقق من المبلغ المستلم");
    return Math.floor((receivedAmountYer / rateToYer) * 100 + 1e-7) / 100;
  }
  return Math.floor((totalYer / rateToYer) * 100 + 1e-7) / 100;
}

function normalizeTier(tier: string | null | undefined): string {
  return (PRICE_TIERS as readonly string[]).includes(tier ?? "") ? (tier as string) : "price";
}

export async function saveSaleDraft(
  input: SaleDraftInput,
): Promise<{ id: string; number: string; paidAmount: number; rateToYer: number }> {
  if (input.lines.length === 0) throw new Error("الفاتورة فارغة");
  const currency = input.currencyCode ?? "YER";
  const { data: rateRow, error: rateError } = await supabase
    .from("exchange_rates")
    .select("rate_to_yer")
    .eq("currency_code", currency)
    .order("effective_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (rateError) throw new Error(rateError.message);
  const rate = Number(rateRow?.rate_to_yer ?? 0);
  if (!(rate > 0)) throw new Error("لا يوجد سعر صرف محدّث لعملة الفاتورة");

  const args = saleDraftArgs(input, rate, extendedDraftArgsSupported !== false);
  let { data, error } = await supabase.rpc("save_sale_draft", args as never);
  if (error && extendedDraftArgsSupported !== false && isMissingExtendedRpcParams(error.message)) {
    extendedDraftArgsSupported = false;
    const legacyArgs = saleDraftArgs(input, rate, false);
    const retry = await supabase.rpc("save_sale_draft", legacyArgs as never);
    data = retry.data;
    error = retry.error;
  } else if (!error && extendedDraftArgsSupported === null && hasExtendedMeta(input)) {
    extendedDraftArgsSupported = true;
  }
  if (error) throw new Error(error.message);
  const id = data as unknown as string;
  if (!id) throw new Error("فشل إنشاء الفاتورة");
  const { data: saved } = await supabase
    .from("sales_invoices")
    .select("number, display_number")
    .eq("id", id)
    .maybeSingle();
  return {
    id,
    number: String(saved?.display_number ?? saved?.number ?? ""),
    paidAmount: args._paid_amount,
    rateToYer: rate,
  };
}

function hasExtendedMeta(input: SaleDraftInput): boolean {
  return Boolean(
    input.referenceNo?.trim() ||
    input.salesRepId ||
    input.salesRepName?.trim() ||
    input.dueDate?.trim(),
  );
}

function saleDraftArgs(input: SaleDraftInput, rate: number, includeExtendedMeta = false) {
  const headerDiscount = num(input.headerDiscountYer);
  const headerTax = num(input.headerTaxYer);
  const total = saleTotalYer(input.lines, headerDiscount, headerTax);

  return {
    _id: input.id ?? null,
    _customer_id: input.customerId,
    _customer_name: input.customerName,
    _warehouse: input.warehouseId,
    _currency_code: input.currencyCode ?? "YER",
    _rate_to_yer: rate,
    _payment_method: input.paymentMethod,
    _affects_drawer: !input.onCredit && (input.affectsDrawer ?? true),
    _paid_amount: salePaidAmount(total, rate, input.onCredit, input.receivedAmountYer),
    _discount_yer: headerDiscount,
    _tax_yer: headerTax,
    _notes: input.notes ?? "",
    _items: input.lines.map((line) => ({
      product_id: line.productId,
      quantity: line.quantity,
      unit_price_yer: line.unitPriceYer,
      price_tier: normalizeTier(line.tier),
      warehouse_id: line.warehouseId || input.warehouseId,
      unit_name: line.unitName || null,
      bonus_qty: num(line.bonusQty),
      line_discount_yer: num(line.lineDiscountYer),
      line_tax_yer: num(line.lineTaxYer),
      note: line.note || null,
    })),
    _document_date: input.documentDate || null,
    _is_backdated: false,
    _backdate_reason: null,
    _manual_number: null,
    ...(includeExtendedMeta && hasExtendedMeta(input)
      ? {
          _reference_no: input.referenceNo?.trim() || null,
          _sales_rep_id: input.salesRepId || null,
          _sales_rep_name: input.salesRepName?.trim() || null,
          _due_date: input.dueDate?.trim() || null,
        }
      : {}),
  };
}

/** Queue a new invoice and its posting together; stock and payment are confirmed by the server. */
export async function queueNewSale(
  input: SaleDraftInput,
  rate: number,
  ownerId?: string,
): Promise<void> {
  if (input.id) throw new Error("تعديل فاتورة محفوظة يتطلب اتصالًا بالإنترنت");
  if (!input.lines.length) throw new Error("الفاتورة فارغة");
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("اتصل بالإنترنت أولًا لحفظ سعر صرف عملة الفاتورة");
  }
  const id = crypto.randomUUID();
  const postId = crypto.randomUUID();
  const documentDate = input.documentDate || new Intl.DateTimeFormat("sv-SE").format(new Date());
  const draftArgs = saleDraftArgs({ ...input, id, documentDate }, rate);
  const payments = singleSalePayment(input, draftArgs._paid_amount);
  await enqueueRpcs(
    [
      {
        id,
        name: "save_sale_draft_offline",
        args: draftArgs,
      },
      {
        id: postId,
        after: id,
        name: payments ? "post_sale_with_payments" : "post_sale_offline",
        args: { _id: id, _operation_id: postId, ...(payments ? { _payments: payments } : {}) },
      },
    ],
    ownerId,
  );
}

/** Posts a saved draft: deducts stock, updates the customer balance and records the cash. */
export type SalePaymentAllocation = {
  payment_method: string;
  amount: number;
  wallet_id?: string;
  reference_no?: string;
};

/** Split amounts are entered in YER; allocate invoice-currency cents without rounding drift. */
export function splitSalePayments(
  rows: { method: string; amount: number; referenceNo?: string }[],
  wallets: { name: string; id: string }[],
  paidAmount: number,
  rateToYer = 1,
): SalePaymentAllocation[] {
  let runningYer = 0;
  let assignedCents = 0;
  const paidCents = Math.round(paidAmount * 100);
  const positive = rows.filter((row) => row.amount > 0);
  return positive
    .map((row, index) => {
      runningYer += row.amount;
      const cumulativeCents =
        index === positive.length - 1
          ? paidCents
          : Math.min(paidCents, Math.floor((runningYer / rateToYer) * 100 + 1e-7));
      const amount = (cumulativeCents - assignedCents) / 100;
      assignedCents = cumulativeCents;
      const wallet = wallets.find((entry) => entry.name === row.method);
      const reference = row.referenceNo?.trim();
      return {
        payment_method: row.method,
        amount,
        ...(wallet ? { wallet_id: wallet.id } : {}),
        ...(reference ? { reference_no: reference } : {}),
      };
    })
    .filter((row) => row.amount > 0);
}

export function singleSalePayment(
  input: Pick<
    SaleDraftInput,
    "paymentMethod" | "walletId" | "onCredit" | "affectsDrawer" | "referenceNo"
  >,
  amount: number,
): SalePaymentAllocation[] | undefined {
  if (input.onCredit || input.affectsDrawer !== false || input.paymentMethod === "mixed")
    return undefined;
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("تحقق من مبلغ الدفع الإلكتروني");
  const reference = input.referenceNo?.trim();
  return [
    {
      payment_method: input.paymentMethod,
      amount,
      ...(input.walletId ? { wallet_id: input.walletId } : {}),
      ...(reference ? { reference_no: reference } : {}),
    },
  ];
}

/** A sent request may have committed even though its response and local queue write failed. */
export class SalePostingOutcomeUnknownError extends Error {
  constructor(
    readonly invoiceId: string,
    cause: unknown,
  ) {
    super(
      `تعذّر تأكيد ترحيل الفاتورة ${invoiceId} أو حفظ طلب المزامنة. تحقق من حالتها قبل إعادة البيع.`,
      { cause },
    );
    this.name = "SalePostingOutcomeUnknownError";
  }
}

/** Avoid overwriting an invoice while its earlier local save or posting is pending. */
export async function assertSaleCanBeSaved(id: string): Promise<void> {
  const queue = await getRpcQueue();
  if (
    queue.some(
      (item) =>
        item.args["_id"] === id &&
        ["save_sale_draft_offline", "post_sale_offline", "post_sale_with_payments"].includes(
          item.name,
        ),
    )
  )
    throw new Error("توجد عملية معلّقة لهذه الفاتورة؛ راجع المزامنة قبل تعديلها أو ترحيلها");
}

export async function postSaleDocument(
  id: string,
  payments?: SalePaymentAllocation[],
  ownerId?: string,
): Promise<"posted" | "queued"> {
  const operationId = crypto.randomUUID();
  const name = payments?.length ? "post_sale_with_payments" : "post_sale_offline";
  const args = payments?.length
    ? { _id: id, _payments: payments, _operation_id: operationId }
    : { _id: id, _operation_id: operationId };
  if (ownerId) {
    const queue = await getRpcQueue();
    const { data: authData } = await supabase.auth.getSession();
    if (authData.session?.user.id !== ownerId)
      throw new Error("تغيّر حساب المستخدم؛ لم يُرسل طلب الترحيل");
    const related = queue.filter(
      (item) =>
        item.args["_id"] === id &&
        ["save_sale_draft_offline", "post_sale_offline", "post_sale_with_payments"].includes(
          item.name,
        ),
    );
    if (related.some((item) => item.ownerId !== ownerId))
      throw new Error("توجد عملية معلّقة لهذه الفاتورة بحساب آخر أو غير معروف؛ راجع المزامنة");
    const pendingDraft = related.find((item) => item.name === "save_sale_draft_offline");
    if (pendingDraft?.status === "manual" || pendingDraft?.stockConflict || pendingDraft?.conflict)
      throw new Error("مسودة الفاتورة المعلّقة تحتاج مراجعة في المزامنة");
    const pendingPost = related.find(
      (item) => item.name === "post_sale_offline" || item.name === "post_sale_with_payments",
    );
    if (pendingPost) {
      if (pendingPost.status === "manual" || pendingPost.stockConflict || pendingPost.conflict)
        throw new Error("طلب ترحيل هذه الفاتورة يحتاج مراجعة في المزامنة");
      if (
        pendingPost.name !== name ||
        JSON.stringify(pendingPost.args["_payments"] ?? null) !==
          JSON.stringify(payments?.length ? payments : null)
      )
        throw new Error("يوجد طلب ترحيل معلّق بمدفوعات مختلفة؛ راجع المزامنة أولًا");
      return "queued";
    }
    if (pendingDraft) {
      await enqueueRpc({ id: operationId, name, args, after: pendingDraft.id }, ownerId);
      return "queued";
    }
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueRpc({ id: operationId, name, args }, ownerId);
    return "queued";
  }
  const enqueueUncertain = async () => {
    try {
      await enqueueRpc({ id: operationId, name, args }, ownerId);
    } catch (queueError) {
      throw new SalePostingOutcomeUnknownError(id, queueError);
    }
    return "queued" as const;
  };
  const uncertainNetwork = (error: unknown) => {
    const message =
      error && typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : "";
    return (
      isTransientNetworkError(error) || isTransientNetworkError(message) || /abort/i.test(message)
    );
  };
  let response: { error: { message: string } | null; status?: number };
  try {
    response = await supabase.rpc(name as never, args as never);
  } catch {
    // An exception can occur after the request was sent, so its outcome is unknown.
    return enqueueUncertain();
  }
  if (response.error) {
    if (
      !uncertainNetwork(response.error) &&
      !(response.status === 0 || (response.status ?? 0) >= 500)
    )
      throw new Error(response.error.message);
    return enqueueUncertain();
  }
  return "posted";
}

/** Check if user can apply discounts to sales invoices */
export function canApplyDiscounts(userRole: string): boolean {
  return userRole === "admin" || userRole === "storekeeper";
}

/** Get discount permission label for display */
export function getDiscountPermissionLabel(userRole: string): string {
  if (userRole === "admin" || userRole === "storekeeper") {
    return "مسموح";
  }
  return "غير مسموح";
}

export async function convertCompanionSalesDocument(kind: "quote" | "order", id: string) {
  const { data, error } = await supabase.rpc("convert_companion_sales_document", {
    _kind: kind,
    _id: id,
  });
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error("لم تُنشأ مسودة الفاتورة");
  return row;
}
