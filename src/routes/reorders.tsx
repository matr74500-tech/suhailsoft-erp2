import { matchesSearch } from "@/lib/arabic";
import { Input } from "@/components/ui/input";
import { formatSystemDate, useSystemTimezone } from "@/lib/dates";
import { errorMessage } from "@/lib/utils";
import { useAuth } from "@/lib/use-auth";
import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PackageCheck, Loader2, Truck } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ReorderAiPanel } from "@/components/ReorderAiPanel";

export const Route = createFileRoute("/reorders")({
  head: () => ({
    meta: [
      { title: "طلبات التوريد | نظام المخزون الذكي" },
      { name: "description", content: "طلبات إعادة التوريد التلقائية عند وصول الصنف لحد الطلب." },
      { property: "og:title", content: "طلبات التوريد | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة إعادة التوريد واستلام البضاعة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReordersPage,
});

function ReordersPage() {
  const { canAction, canField } = useAuth();
  const { reorders, products, warehouses, loading, reload } = useInventory();
  const [busy, setBusy] = useState<string | null>(null);
  const submitting = useRef(false);
  const [received, setReceived] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [warehouse, setWarehouse] = useState("all");
  const tz = useSystemTimezone();
  const pName = (id: string) => products.find((p) => p.id === id)?.name ?? "—";
  const wName = (id: string) => warehouses.find((w) => w.id === id)?.name ?? "—";

  const isPending = (row: (typeof reorders)[number]) =>
    row.status === "pending" && !received.has(row.id);
  const visible = reorders
    .filter(
      (row) =>
        (warehouse === "all" || row.warehouse_id === warehouse) &&
        (filter === "all" || (filter === "pending" ? isPending(row) : !isPending(row))) &&
        matchesSearch([pName(row.product_id), wName(row.warehouse_id)], query),
    )
    .sort(
      (a, b) =>
        Number(isPending(b)) - Number(isPending(a)) || b.created_at.localeCompare(a.created_at),
    );

  async function receive(id: string) {
    if (submitting.current || received.has(id) || !canAction("reorders.receive")) return;
    submitting.current = true;
    setBusy(id);
    try {
      const { error } = await supabase.rpc("receive_reorder", { _id: id });
      if (error) throw error;
      setReceived((prev) => new Set([...prev, id]));
      toast.success("تم استلام التوريد وإضافته للمخزون");
      await reload();
    } catch (error) {
      toast.error(`تعذّر استلام الطلب: ${errorMessage(error)}`);
    } finally {
      submitting.current = false;
      setBusy(null);
    }
  }

  return (
    <AppShell title="طلبات التوريد" roles={["storekeeper"]}>
      <ReorderAiPanel />
      <p className="text-sm text-muted-foreground mb-4">
        تُنشأ الطلبات تلقائياً عندما تنخفض كمية صنف إلى حد الطلب في أي مستودع.
      </p>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Input
          aria-label="بحث بطلبات التوريد"
          placeholder="ابحث بالصنف أو المستودع"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="حالة طلب التوريد"
          className="h-10 rounded-md border bg-card px-3"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">كل الطلبات</option>
          <option value="pending">قيد الانتظار</option>
          <option value="received">المستلمة</option>
        </select>
        <select
          aria-label="مستودع التوريد"
          className="h-10 rounded-md border bg-card px-3"
          value={warehouse}
          onChange={(event) => setWarehouse(event.target.value)}
        >
          <option value="all">كل المستودعات</option>
          {warehouses.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
      </div>
      <p role="status" className="mb-2 text-sm text-muted-foreground">
        {loading ? "جارٍ تحميل طلبات التوريد…" : `${visible.length} طلب مطابق`}
      </p>
      <div className="rounded-xl bg-card shadow-card divide-y">
        {visible.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-4">
            <Truck className={`size-5 ${isPending(r) ? "text-warning" : "text-success"}`} />
            <div className="flex-1">
              <div className="font-medium">{pName(r.product_id)}</div>
              <div className="text-xs text-muted-foreground">
                {wName(r.warehouse_id)}{" "}
                {canField("quantity") && `· الكمية المطلوبة: ${Number(r.quantity)}`} ·{" "}
                {formatSystemDate(r.created_at, tz, "date")}
              </div>
            </div>
            {isPending(r) ? (
              <Button
                size="sm"
                onClick={() => receive(r.id)}
                disabled={!canAction("reorders.receive") || busy !== null}
              >
                {busy === r.id ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <PackageCheck className="size-4" />
                )}{" "}
                استلام
              </Button>
            ) : (
              <span className="text-xs rounded-full bg-success/15 text-success px-3 py-1">
                مُستلم
              </span>
            )}
          </div>
        ))}
        {!loading && visible.length === 0 && (
          <p className="p-8 text-center text-muted-foreground">لا توجد طلبات توريد تطابق الفلاتر</p>
        )}
      </div>
    </AppShell>
  );
}
