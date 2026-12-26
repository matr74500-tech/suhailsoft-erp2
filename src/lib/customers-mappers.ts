import type { Tables } from "@/integrations/supabase/types";

export type Customer = {
  id: string;
  name: string;
  phone: string;
  secondary_phone?: string;
  address: string;
  customer_type: "cash" | "credit" | "wholesale";
  credit_limit: number;
  balance: number;
  code?: string;
  created_at: string;
  last_sale_at?: string | null;
  inactive_alert_enabled?: boolean;
};

export type PaymentPlan = {
  id: string;
  customerId: string;
  totalAmount: number;
  installmentsCount: number;
  dueDate: string;
  status: "active" | "completed" | "overdue" | "cancelled";
};

export type Voucher = {
  id: string;
  type: "receipt" | "payment";
  customerId: string;
  amount: number;
  currency: string;
  method: string;
  payee: string;
  notes: string;
  at: string;
  status: "draft" | "posted" | "cancelled";
};

export function mapPaymentPlan(row: Tables<"customer_payment_plans">): PaymentPlan {
  return {
    id: row.id,
    customerId: row.customer_id,
    totalAmount: row.total_amount_yer,
    installmentsCount: row.installments_count,
    dueDate: row.due_date,
    status: row.status as PaymentPlan["status"],
  };
}

export function mapCustomer(row: Tables<"customers">): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    ...(row.secondary_phone ? { secondary_phone: row.secondary_phone } : {}),
    address: row.address,
    customer_type: row.customer_type as Customer["customer_type"],
    credit_limit: row.credit_limit_yer,
    balance: row.balance_yer,
    ...(row.code ? { code: row.code } : {}),
    created_at: row.created_at,
    last_sale_at: row.last_sale_at,
    inactive_alert_enabled: row.inactive_alert_enabled,
  };
}

export function mapVoucher(row: Tables<"vouchers">): Voucher {
  return {
    id: row.id,
    type: row.kind as Voucher["type"],
    customerId: row.customer_id ?? "",
    amount: row.amount,
    currency: row.currency_code,
    method: row.payment_method,
    payee: row.payee ?? "",
    notes: row.notes ?? "",
    at: row.created_at,
    status: row.status as Voucher["status"],
  };
}

export function isInactiveCustomer(customer: Customer, days: number | null): boolean {
  if (!days) return false;
  const timestamp = Date.parse(customer.last_sale_at ?? customer.created_at);
  return Number.isFinite(timestamp) && Date.now() - timestamp >= days * 86400000;
}
