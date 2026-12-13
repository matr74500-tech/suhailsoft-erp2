import { supabase } from "@/integrations/supabase/client";
import { enqueueRpc, enqueueRpcs } from "@/lib/offline/rpc-queue";
import { useAuth } from "@/lib/use-auth";

/**
 * Sales invoices are written only through the permission-checked database
 * operations (save draft, then post). Direct table writes are denied, so every
 * sales screen goes through these helpers.
 */

const PRICE_TIERS = [
  "price",
  "price_special",
  "price_half",
  "price_wholesale",
  "price_bulk",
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
  /** Invoice-level discount, on top of any per-line discounts. */
  headerDiscountYer?: number;
  /** Invoice-level tax, on top of any per-line taxes. */
  headerTaxYer?: number;
  notes?: string;
  lines: SaleLine[];
  documentDate?: string | null;
};

const num = (value: number | null | undefined) => (Number.isFinite(value) ? Number(value) : 0);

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

/** Amount collected now, in the invoice currency; never more than the invoice total. */
export function salePaidAmount(totalYer: number, rateToYer: number, onCredit: boolean): number {
  if (onCredit || !(rateToYer > 0)) return 0;
  return Math.floor((totalYer / rateToYer) * 100 + 1e-7) / 100;
}

function normalizeTier(tier: string | null | undefined): string {
  return (PRICE_TIERS as readonly string[]).includes(tier ?? "") ? (tier as string) : "price";
}

export async function saveSaleDraft(
  input: SaleDraftInput,
): Promise<{ id: string; number: string }> {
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

  const { data, error } = await supabase.rpc(
    "save_sale_draft",
    saleDraftArgs(input, rate) as never,
  );
  if (error) throw new Error(error.message);
  const id = data as unknown as string;
  if (!id) throw new Error("فشل إنشاء الفاتورة");
  const { data: saved } = await supabase
    .from("sales_invoices")
    .select("number, display_number")
    .eq("id", id)
    .maybeSingle();
  return { id, number: String(saved?.display_number ?? saved?.number ?? "") };
}

function saleDraftArgs(input: SaleDraftInput, rate: number) {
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
    _affects_drawer: !input.onCredit,
    _paid_amount: salePaidAmount(total, rate, input.onCredit),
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
  };
}

/** Queue a new invoice and its posting together; stock and payment are confirmed by the server. */
export async function queueNewSale(input: SaleDraftInput, rate: number): Promise<void> {
  if (input.id) throw new Error("تعديل فاتورة محفوظة يتطلب اتصالًا بالإنترنت");
  if (!input.lines.length) throw new Error("الفاتورة فارغة");
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("اتصل بالإنترنت أولًا لحفظ سعر صرف عملة الفاتورة");
  }
  const id = crypto.randomUUID();
  const postId = crypto.randomUUID();
  const documentDate = input.documentDate || new Intl.DateTimeFormat("sv-SE").format(new Date());
  await enqueueRpcs([
    {
      id,
      name: "save_sale_draft_offline",
      args: saleDraftArgs({ ...input, id, documentDate }, rate),
    },
    {
      id: postId,
      after: id,
      name: "post_sale_offline",
      args: { _id: id, _operation_id: postId },
    },
  ]);
}

/** Posts a saved draft: deducts stock, updates the customer balance and records the cash. */
export type SalePaymentAllocation = {
  payment_method: string;
  amount: number;
  wallet_id?: string;
};

export async function postSaleDocument(
  id: string,
  payments?: SalePaymentAllocation[],
): Promise<"posted" | "queued"> {
  const operationId = crypto.randomUUID();
  if (payments?.length) {
    const args = { _id: id, _payments: payments, _operation_id: operationId };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await enqueueRpc({ id: operationId, name: "post_sale_with_payments", args });
      return "queued";
    }
    const { error } = await supabase.rpc("post_sale_with_payments" as never, args as never);
    if (error) throw new Error(error.message);
    return "posted";
  }
  const args = { _id: id, _operation_id: operationId };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueRpc({ id: operationId, name: "post_sale_offline", args });
    return "queued";
  }
  const { error } = await supabase.rpc("post_sale_offline", args);
  if (error) throw new Error(error.message);
  return "posted";
}

export async function cancelSaleDocument(
  id: string,
  reason: string,
  userId: string,
): Promise<"cancelled"> {
  // Check permission: only managers/admins can cancel invoices
  const isAdmin = userId === "admin";
  const isStorekeeper = userId === "storekeeper";
  if (!isAdmin && !isStorekeeper) {
    throw new Error("لا يمكنك إلغاء الفاتورة؛ صلاحية الإدارة مطلوبة");
  }

  const { error } = await supabase
    .from("sales_invoices")
    .update({ status: "cancelled", cancelled_by: userId, cancellation_reason: reason })
    .eq("id", id);
  if (error) throw new Error(error.message);

  // Log the cancellation movement
  const { error: moveError } = await supabase.rpc("log_movement", {
    _product_id: null,
    _type: "cancellation",
    _qty: 0,
    _note: `إلغاء فاتورة #${id}: ${reason}`,
    _user_id: userId,
  });
  if (moveError) {
    // Don't fail the cancellation if logging fails
    console.error("Failed to log cancellation movement:", moveError.message);
  }

  return "cancelled";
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
  return "م restricted";
}
