import { loadReorderInputs, ReorderDataLimitError } from "./reorder-data.server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { REORDER_PERIODS, type ReorderAnalysisResult } from "./reorder-analysis";
import { analyzeReorderData } from "./reorder-analysis.server";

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

    let rows: Awaited<ReturnType<typeof loadReorderInputs>>["rows"] = [];
    let salesLines = 0;
    let salesAvailable = false;
    if (data.useSystemData) {
      const { data: canQty } = await supabase.rpc("employee_can", {
        _user_id: userId,
        _kind: "fields",
        _key: "quantity",
      });
      if (!canQty)
        return { ok: false, error: "لا تملك صلاحية الاطلاع على الكميات، أدخل البيانات يدويًا." };
      const since = new Date(Date.now() - data.days * 86_400_000).toISOString().slice(0, 10);
      try {
        ({ rows, salesLines, salesAvailable } = await loadReorderInputs(supabase, userId, since));
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof ReorderDataLimitError
              ? "تجاوزت البيانات ٢٠٬٠٠٠ سجل. اختر فترة أقصر أو استخدم بيانات يدوية."
              : "تعذّر تحميل بيانات المخزون والمبيعات والتوريد كاملة. حاول مجددًا.",
        };
      }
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
      salesAvailable,
      manualData: data.manualData,
      question: data.question,
    });
  });
