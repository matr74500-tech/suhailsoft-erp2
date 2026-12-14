import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { analyzeReorders } from "@/lib/reorder-analysis.functions";
import { REORDER_PERIODS, type ReorderSuggestion } from "@/lib/reorder-analysis";

const PRIORITY_VARIANT: Record<
  ReorderSuggestion["priority"],
  "destructive" | "default" | "secondary"
> = {
  عاجل: "destructive",
  متوسط: "default",
  منخفض: "secondary",
};

export function ReorderAiPanel() {
  const [useSystemData, setUseSystemData] = useState(true);
  const [days, setDays] = useState<(typeof REORDER_PERIODS)[number]>(30);
  const [manualData, setManualData] = useState("");
  const [question, setQuestion] = useState("");
  const analyze = useServerFn(analyzeReorders);
  const mutation = useMutation({
    mutationFn: () => analyze({ data: { useSystemData, days, manualData, question } }),
  });
  const result = mutation.data;
  const canSubmit = useSystemData || manualData.trim().length > 0;

  return (
    <section
      className="mb-6 space-y-4 rounded-xl bg-card p-5 shadow-card"
      aria-labelledby="reorder-ai-title"
    >
      <div>
        <h2 id="reorder-ai-title" className="flex items-center gap-2 text-lg font-bold">
          <Sparkles className="size-5 text-primary" />
          مساعد إعادة التوريد الذكي
        </h2>
        <p className="text-sm text-muted-foreground">
          حلّل المبيعات والأرصدة واحصل على كميات توريد مقترحة، أو اطرح سؤالًا عنها. النتائج إرشادية
          وتحتاج مراجعتك قبل الطلب.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-2">
          <Switch
            id="reorder-ai-system"
            checked={useSystemData}
            onCheckedChange={setUseSystemData}
          />
          <Label htmlFor="reorder-ai-system">استخدم بيانات المخزون والمبيعات من النظام</Label>
        </div>
        {useSystemData && (
          <div className="flex items-center gap-2">
            <Label htmlFor="reorder-ai-days">فترة المبيعات</Label>
            <Select
              value={String(days)}
              onValueChange={(v) => setDays(REORDER_PERIODS.find((p) => String(p) === v) ?? 30)}
            >
              <SelectTrigger id="reorder-ai-days" className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REORDER_PERIODS.map((p) => (
                  <SelectItem key={p} value={String(p)}>
                    آخر {p} يومًا
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="reorder-ai-manual">بيانات تدخلها يدويًا (اختياري)</Label>
          <Textarea
            id="reorder-ai-manual"
            rows={5}
            maxLength={8000}
            value={manualData}
            onChange={(e) => setManualData(e.target.value)}
            placeholder={
              "مثال:\nأرز 10 كجم — الرصيد 12 كيس — المباع آخر شهر 60 كيس\nزيت 1.5 لتر — الرصيد 40 — المباع 25"
            }
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="reorder-ai-question">سؤالك (اختياري)</Label>
          <Textarea
            id="reorder-ai-question"
            rows={5}
            maxLength={1000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="مثال: ما الأصناف التي ستنفد خلال أسبوعين؟"
          />
        </div>
      </div>

      <Button onClick={() => mutation.mutate()} disabled={mutation.isPending || !canSubmit}>
        {mutation.isPending ? (
          <>
            <Loader2 className="animate-spin" />
            جارٍ التحليل…
          </>
        ) : (
          <>
            <Sparkles />
            حلّل واقترح التوريد
          </>
        )}
      </Button>
      {!canSubmit && (
        <p className="text-xs text-muted-foreground">فعّل بيانات النظام أو أدخل بيانات يدويًا.</p>
      )}

      {mutation.isError && (
        <p role="alert" className="text-sm font-bold text-destructive">
          تعذّر إكمال التحليل، حاول مرة أخرى.
        </p>
      )}
      {result && !result.ok && (
        <p role="alert" className="text-sm font-bold text-destructive">
          {result.error}
        </p>
      )}
      {result?.ok && (
        <div
          className="space-y-4 rounded-lg border border-primary/20 bg-secondary p-4"
          data-testid="reorder-ai-result"
        >
          {result.itemsAnalyzed > 0 && (
            <div className="text-xs font-bold text-muted-foreground">
              تم تحليل {result.itemsAnalyzed} صنفًا و{result.salesLines} بند بيع من النظام
              {!result.salesAvailable
                ? " (المبيعات غير متاحة بسبب صلاحيات الحساب)"
                : result.salesLines === 0
                  ? " (لا توجد مبيعات مرحّلة في الفترة)"
                  : ""}
            </div>
          )}
          <div>
            <h3 className="mb-1 font-bold">الملخص</h3>
            <p className="whitespace-pre-wrap text-sm leading-7">{result.summary}</p>
          </div>
          {result.answer && (
            <div>
              <h3 className="mb-1 font-bold">إجابة سؤالك</h3>
              <p className="whitespace-pre-wrap text-sm leading-7">{result.answer}</p>
            </div>
          )}
          <div>
            <h3 className="mb-2 font-bold">إجراءات التوريد المقترحة</h3>
            {result.suggestions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                لا توجد اقتراحات توريد بناءً على هذه البيانات.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap text-right">الصنف</TableHead>
                      <TableHead className="whitespace-nowrap text-right">الرصيد</TableHead>
                      <TableHead className="whitespace-nowrap text-right">
                        الكمية المقترحة
                      </TableHead>
                      <TableHead className="whitespace-nowrap text-right">الأولوية</TableHead>
                      <TableHead className="whitespace-nowrap text-right">السبب</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.suggestions.map((s, i) => (
                      <TableRow key={`${s.product}-${i}`}>
                        <TableCell className="whitespace-nowrap font-medium">{s.product}</TableCell>
                        <TableCell className="font-mono">{s.current_stock ?? "—"}</TableCell>
                        <TableCell className="font-mono font-bold">{s.suggested_qty}</TableCell>
                        <TableCell>
                          <Badge
                            className="whitespace-nowrap"
                            variant={PRIORITY_VARIANT[s.priority]}
                          >
                            {s.priority}
                          </Badge>
                        </TableCell>
                        <TableCell className="min-w-64 text-sm text-muted-foreground">
                          {s.reason}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
