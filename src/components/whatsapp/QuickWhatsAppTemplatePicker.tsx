import { useState } from "react";
import { MessageSquare, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuickWhatsAppTemplates, type QuickWhatsAppTemplate } from "@/lib/optional-features";
import { renderQuickWhatsAppTemplate } from "@/lib/phase5-ops";

export function QuickWhatsAppTemplatesEditor({ userId }: { userId?: string | null | undefined }) {
  const { templates, save, reset } = useQuickWhatsAppTemplates(userId);
  const [draft, setDraft] = useState<QuickWhatsAppTemplate[] | null>(null);
  const items = draft ?? templates;

  const handleSave = () => {
    const cleaned = items
      .map((item) => ({ ...item, label: item.label.trim(), body: item.body.trim() }))
      .filter((item) => item.label && item.body);
    if (!cleaned.length) {
      toast.error("أبقِ قالباً واحداً على الأقل بعنوان ونص صالحين");
      return;
    }
    save(cleaned);
    setDraft(null);
    toast.success("تم حفظ قوالب واتساب السريعة");
  };

  return (
    <section
      aria-label="قوالب رسائل واتساب السريعة"
      className="mt-6 rounded-xl border border-primary/30 bg-card p-4 shadow-card space-y-4"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="size-5 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-foreground">
              قوالب رسائل واتساب السريعة (ميزة اختيارية)
            </h2>
            <p className="text-xs text-muted-foreground">
              تظهر في متابعة ديون العملاء لتجهيز رسائل السداد والعروض ومتابعة الفواتير بضغطة واحدة.
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            reset();
            setDraft(null);
            toast.info("تمت استعادة القوالب الافتراضية");
          }}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          استعادة الافتراضي
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {items.map((tpl, idx) => (
          <div key={tpl.id} className="rounded-lg border border-border bg-background p-3 space-y-2">
            <div className="space-y-1">
              <Label htmlFor={`wa-tpl-title-${tpl.id}`} className="text-xs">
                العنوان
              </Label>
              <Input
                id={`wa-tpl-title-${tpl.id}`}
                value={tpl.label}
                onChange={(e) => {
                  const next = items.map((row, i) =>
                    i === idx ? { ...row, label: e.target.value } : row,
                  );
                  setDraft(next);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`wa-tpl-body-${tpl.id}`} className="text-xs">
                النص
              </Label>
              <textarea
                id={`wa-tpl-body-${tpl.id}`}
                rows={4}
                value={tpl.body}
                onChange={(e) => {
                  const next = items.map((row, i) =>
                    i === idx ? { ...row, body: e.target.value } : row,
                  );
                  setDraft(next);
                }}
                className="w-full rounded-md border border-input bg-card p-2 text-xs leading-relaxed"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">
          المتغيرات: {"{{customerName}}"} · {"{{balance}}"} · {"{{invoiceNumber}}"} ·{" "}
          {"{{shopName}}"} · {"{{date}}"} · {"{{offerText}}"}
        </span>
        <div className="flex items-center gap-2">
          {draft && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
              إلغاء
            </Button>
          )}
          <Button type="button" size="sm" onClick={handleSave}>
            حفظ القوالب
          </Button>
        </div>
      </div>
    </section>
  );
}

interface QuickTemplateBarProps {
  userId?: string | null | undefined;
  selectedId: string;
  onSelect: (id: string) => void;
}

export function QuickTemplateSelector({ userId, selectedId, onSelect }: QuickTemplateBarProps) {
  const { templates } = useQuickWhatsAppTemplates(userId);
  if (!templates.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-muted-foreground">قالب واتساب:</span>
      {templates.map((tpl) => {
        const active = tpl.id === selectedId;
        return (
          <button
            key={tpl.id}
            type="button"
            onClick={() => onSelect(tpl.id)}
            aria-pressed={active}
            className={
              active
                ? "rounded-md border border-primary bg-primary px-2.5 py-1 font-bold text-primary-foreground"
                : "rounded-md border border-border bg-card px-2.5 py-1 font-medium text-foreground hover:border-primary/60"
            }
          >
            {tpl.label}
          </button>
        );
      })}
    </div>
  );
}

export function formatQuickWhatsAppMessage(
  templates: QuickWhatsAppTemplate[],
  selectedId: string,
  values: Record<string, string | number | null | undefined>,
  fallback: string,
): string {
  const found = templates.find((t) => t.id === selectedId) ?? templates[0];
  if (!found) return fallback;
  return renderQuickWhatsAppTemplate(found.body, values);
}
