import { loadVisibleProducts } from "./visible-products";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { REORDER_PERIODS, buildReorderRows, type ReorderAnalysisResult } from "./reorder-analysis";
import { analyzeReorderData } from "./reorder-analysis.server";

const PAGE = 1000;
const MAX_PAGES = 20;

type Page<T> = { data: T[] | null; error: unknown };
/** The API returns at most 1000 rows per request, so read in pages. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<Page<T>>) {
  const all: T[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await page(i * PAGE, (i + 1) * PAGE - 1);
    if (error) return null;
    all.push(...(data ?? []));
    if ((data ?? []).length < PAGE) break;
  }
  return all;
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

const inputSchema = z
  .object({
    useSystemData: z.boolean(),
    days: z.union([
      z.literal(REORDER_PERIODS[0]),
      z.literal(REORDER_PERIODS[1]),
      z.literal(REORDER_PERIODS[2]),
    ]),
    manualData: z.string().trim().max(8000),
    question: z.string().trim().max(1000),
  })
  .refine((d) => d.useSystemData || d.manualData.length > 0, {
    message: "أدخل بيانات أو فعّل بيانات النظام",
  });

export const analyzeReorders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }): Promise<ReorderAnalysisResult> => {
    const { supabase, userId } = context;
    const { data: allowed } = await supabase.rpc("employee_can", {
      _user_id: userId,
      _kind: "pages",
      _key: "reorders",
    });
    if (!allowed) return { ok: false, error: "المساعد متاح لمن يملك صلاحية شاشة التوريد فقط." };

    let rows: ReturnType<typeof buildReorderRows> = [];
    let salesLines = 0;
    if (data.useSystemData) {
      const { data: canQty } = await supabase.rpc("employee_can", {
        _user_id: userId,
        _kind: "fields",
        _key: "quantity",
      });
      if (!canQty)
        return { ok: false, error: "لا تملك صلاحية الاطلاع على الكميات، أدخل البيانات يدويًا." };
      const since = new Date(Date.now() - data.days * 86_400_000).toISOString().slice(0, 10);
      // Every read runs as the signed-in employee, so field and page permissions apply.
      const [products, stock, sales, pending] = await Promise.all([
        loadVisibleProducts(supabase).catch(() => null),
        readAll((from, to) =>
          supabase.from("stock").select("product_id, quantity").range(from, to),
        ),
        readAll((from, to) =>
          supabase
            .from("sales_items")
            .select("product_id, quantity, sales_invoices!inner(status, document_date)")
            .eq("sales_invoices.status", "posted")
            .gte("sales_invoices.document_date", since)
            .order("id")
            .range(from, to),
        ),
        readAll((from, to) =>
          supabase
            .from("reorder_requests")
            .select("product_id, quantity")
            .eq("status", "pending")
            .range(from, to),
        ),
      ]);
      if (!products || !stock) return { ok: false, error: "تعذّر قراءة بيانات المخزون." };
      const list = (Array.isArray(products.data) ? products.data : []).flatMap((p) => {
        if (!p || typeof p !== "object" || Array.isArray(p)) return [];
        const id = str(p["id"]);
        if (!id) return [];
        return [
          {
            id,
            name: str(p["name"]),
            code: str(p["code"]),
            unit: str(p["unit"]),
            reorder_level: Number(p["reorder_level"]) || 0,
            reorder_qty: Number(p["reorder_qty"]) || 0,
          },
        ];
      });
      salesLines = sales?.length ?? 0;
      rows = buildReorderRows(list, stock, sales ?? [], pending ?? []);
      if (!rows.length && !data.manualData)
        return {
          ok: false,
          error:
            "لا توجد في النظام أصناف ناقصة ولا مبيعات مرحّلة في هذه الفترة. أدخل البيانات يدويًا أو اختر فترة أطول.",
        };
    }
    return analyzeReorderData({
      rows,
      days: data.days,
      salesLines,
      manualData: data.manualData,
      question: data.question,
    });
  });
