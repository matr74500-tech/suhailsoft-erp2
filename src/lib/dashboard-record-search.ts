import { supabase } from "@/integrations/supabase/client";
import { recordSearchFilters, type RecordSource, type SearchResult } from "@/lib/dashboard-search";

const FETCH_LIMIT = 25;

function documentTitle(type: string, number: number, displayNumber?: string | null) {
  return `${type} #${displayNumber || number}`;
}

export async function searchRecordSource(
  source: RecordSource,
  query: string,
  signal: AbortSignal,
  voucherKind?: "receipt" | "payment",
): Promise<SearchResult[]> {
  switch (source) {
    case "sales": {
      const request = supabase
        .from("sales_invoices")
        .select("id,number,display_number,customer_name,reference_no");
      for (const filter of recordSearchFilters(
        query,
        ["display_number", "customer_name", "reference_no"],
        true,
      ))
        request.or(filter);
      const { data, error } = await request
        .order("created_at", { ascending: false })
        .limit(FETCH_LIMIT)
        .abortSignal(signal);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        kind: "sale",
        category: "invoices",
        title: documentTitle("فاتورة بيع", row.number, row.display_number),
        detail: row.customer_name || undefined,
        identifiers: [String(row.number), row.display_number, row.reference_no],
      }));
    }
    case "purchases": {
      const request = supabase.from("purchase_invoices").select("id,number,supplier");
      for (const filter of recordSearchFilters(query, ["supplier"], true)) request.or(filter);
      const { data, error } = await request
        .order("created_at", { ascending: false })
        .limit(FETCH_LIMIT)
        .abortSignal(signal);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        kind: "purchase",
        category: "invoices",
        title: documentTitle("فاتورة مشتريات", row.number),
        detail: row.supplier || undefined,
        identifiers: [String(row.number)],
      }));
    }
    case "vouchers": {
      const request = supabase
        .from("vouchers")
        .select("id,number,display_number,payee,kind")
        .in("kind", voucherKind ? [voucherKind] : ["receipt", "payment"]);
      for (const filter of recordSearchFilters(query, ["display_number", "payee"], true))
        request.or(filter);
      const { data, error } = await request
        .order("created_at", { ascending: false })
        .limit(FETCH_LIMIT)
        .abortSignal(signal);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        kind: "voucher",
        category: "vouchers",
        voucherTab: row.kind === "receipt" ? "receipts" : "payments",
        title: documentTitle(
          row.kind === "receipt" ? "سند قبض" : "سند صرف",
          row.number,
          row.display_number,
        ),
        detail: row.payee || undefined,
        identifiers: [String(row.number), row.display_number],
      }));
    }
    case "customers": {
      const request = supabase
        .from("customers")
        .select("id,name,code,phone,secondary_phone")
        .eq("active", true);
      for (const filter of recordSearchFilters(query, ["name", "code", "phone", "secondary_phone"]))
        request.or(filter);
      const { data, error } = await request.order("name").limit(FETCH_LIMIT).abortSignal(signal);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        kind: "customer",
        category: "customers",
        title: row.name,
        detail: [row.code, row.phone].filter(Boolean).join(" · "),
        identifiers: [row.code, row.phone, row.secondary_phone],
      }));
    }
    case "suppliers": {
      const request = supabase.from("suppliers").select("id,name,code,phone").eq("active", true);
      for (const filter of recordSearchFilters(query, ["name", "code", "phone"]))
        request.or(filter);
      const { data, error } = await request.order("name").limit(FETCH_LIMIT).abortSignal(signal);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        kind: "supplier",
        category: "suppliers",
        title: row.name,
        detail: [row.code, row.phone].filter(Boolean).join(" · "),
        identifiers: [row.code, row.phone],
      }));
    }
  }
}
