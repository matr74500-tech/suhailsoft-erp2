import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/use-auth";

type SalesInvoice = Tables<"sales_invoices">;

export function SalesSearchInvoice({ invoiceId }: { invoiceId: string }) {
  const { session, canPage } = useAuth();
  const salesAllowed = canPage("sales");
  const [invoice, setInvoice] = useState<Pick<
    SalesInvoice,
    "number" | "display_number" | "customer_name" | "document_date" | "total_yer"
  > | null>();

  useEffect(() => {
    if (!session?.user.id || !salesAllowed) return;
    const abort = new AbortController();
    void supabase
      .from("sales_invoices")
      .select("number,display_number,customer_name,document_date,total_yer")
      .eq("id", invoiceId)
      .abortSignal(abort.signal)
      .maybeSingle()
      .then(({ data }) => {
        if (!abort.signal.aborted) setInvoice(data);
      });
    return () => abort.abort();
  }, [invoiceId, session?.user.id, salesAllowed]);

  return (
    <AppShell title="فاتورة البيع">
      <section dir="rtl" className="space-y-3 rounded-xl border bg-card p-4">
        {invoice ? (
          <>
            <h2 className="text-xl font-bold">
              فاتورة بيع #{invoice.display_number || invoice.number}
            </h2>
            <p className="text-sm text-muted-foreground">
              {invoice.customer_name || "عميل نقدي"} · {invoice.document_date}
            </p>
            <p className="font-bold tabular-nums">
              الإجمالي: {Number(invoice.total_yer).toFixed(2)} ر.ي
            </p>
          </>
        ) : (
          <p role="status" className="text-muted-foreground">
            {invoice === undefined ? "جارٍ تحميل الفاتورة…" : "لم تظهر الفاتورة المحددة"}
          </p>
        )}
        <Button asChild variant="outline">
          <Link to="/sales" search={{ view: "invoice" }}>
            فتح شاشة المبيعات
          </Link>
        </Button>
      </section>
    </AppShell>
  );
}
