import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Tags,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  OPTIONAL_FEATURES_CATALOG,
  useOptionalFeatures,
  useQuickWhatsAppTemplates,
  type OptionalFeatureKey,
  type QuickWhatsAppTemplate,
} from "@/lib/optional-features";
import { cn } from "@/lib/utils";
import type { FileRouteTypes } from "@/routeTree.gen";

const FEATURE_ICONS: Record<OptionalFeatureKey, typeof ArrowLeftRight> = {
  smartTransferBalancer: ArrowLeftRight,
  purchasePriceAlerts: TrendingUp,
  priceChangeLabelQueue: Tags,
  whatsappQuickTemplates: MessageSquare,
  customDashboardKpis: BarChart3,
  offlineConflictAssistant: RefreshCw,
};

export function OptionalFeaturesPanel({ userId }: { userId?: string | null | undefined }) {
  const { features, setFeature, setAll } = useOptionalFeatures(userId);
  const {
    templates,
    save: saveTemplates,
    reset: resetTemplates,
  } = useQuickWhatsAppTemplates(userId);
  const [draftTemplates, setDraftTemplates] = useState<QuickWhatsAppTemplate[] | null>(null);

  const activeCount = OPTIONAL_FEATURES_CATALOG.filter((item) => features[item.key]).length;
  const shownTemplates = draftTemplates ?? templates;

  const handleToggle = (key: OptionalFeatureKey, enabled: boolean, title: string) => {
    setFeature(key, enabled);
    toast.success(enabled ? `تم تفعيل: ${title}` : `تم إيقاف: ${title}`);
  };

  const handleSaveTemplates = () => {
    const cleaned = shownTemplates
      .map((item) => ({
        ...item,
        label: item.label.trim(),
        body: item.body.trim(),
      }))
      .filter((item) => item.label && item.body);
    if (cleaned.length === 0) {
      toast.error("احتفظ بقالب واحد على الأقل بعنوان ونص صالحين");
      return;
    }
    saveTemplates(cleaned);
    setDraftTemplates(null);
    toast.success("تم حفظ قوالب رسائل واتساب السريعة");
  };

  return (
    <div className="mt-4 space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">الميزات الاختيارية للنظام</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            جميع هذه الميزات اختيارية بالكامل وليست إجبارية. فعّل فقط ما يناسب طبيعة عملك ليظهر في
            الشاشات المرتبطة به فوراً ({activeCount} من {OPTIONAL_FEATURES_CATALOG.length} مفعّلة).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setAll(true);
              toast.success("تم تفعيل جميع الميزات الاختيارية");
            }}
            disabled={activeCount === OPTIONAL_FEATURES_CATALOG.length}
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            تفعيل الكل
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setAll(false);
              toast.info("تم إيقاف جميع الميزات الاختيارية");
            }}
            disabled={activeCount === 0}
          >
            إيقاف الكل
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {OPTIONAL_FEATURES_CATALOG.map((item) => {
          const Icon = FEATURE_ICONS[item.key];
          const enabled = features[item.key];
          const switchId = `optional-feature-${item.key}`;
          return (
            <article
              key={item.key}
              className={cn(
                "flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 shadow-card transition-colors",
                enabled ? "border-primary/45 bg-primary/5" : "border-border",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-lg border",
                      enabled
                        ? "border-primary/25 bg-primary text-primary-foreground"
                        : "border-border bg-muted text-muted-foreground",
                    )}
                    aria-hidden="true"
                  >
                    <Icon className="size-5" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <Label
                      htmlFor={switchId}
                      className="cursor-pointer text-sm font-bold leading-snug"
                    >
                      {item.title}
                    </Label>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
                <Switch
                  id={switchId}
                  checked={enabled}
                  aria-label={item.title}
                  onCheckedChange={(checked) => handleToggle(item.key, checked, item.title)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs">
                <span
                  className={cn(
                    "font-semibold",
                    enabled ? "text-success" : "text-muted-foreground",
                  )}
                >
                  {enabled ? "مفعّل حالياً" : "معطّل (اختياري)"}
                </span>
                <Link
                  to={item.targetPath as FileRouteTypes["to"]}
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  <span>{item.targetLabel}</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      {features.whatsappQuickTemplates && (
        <section
          aria-label="تخصيص قوالب رسائل واتساب السريعة"
          className="rounded-xl border border-border bg-card p-4 shadow-card space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">قوالب رسائل واتساب السريعة</h3>
              <p className="text-xs text-muted-foreground">
                المتغيرات المتاحة: {"{{customerName}}"}، {"{{balance}}"}، {"{{invoiceNumber}}"}،{" "}
                {"{{shopName}}"}، {"{{date}}"}، {"{{offerText}}"}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                resetTemplates();
                setDraftTemplates(null);
                toast.info("تمت استعادة القوالب الافتراضية");
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              استعادة الافتراضي
            </Button>
          </div>

          <div className="space-y-3">
            {shownTemplates.map((tpl, index) => (
              <div
                key={tpl.id}
                className="rounded-lg border border-border bg-background p-3 space-y-2"
              >
                <div className="space-y-1">
                  <Label htmlFor={`quick-wa-label-${tpl.id}`} className="text-xs">
                    عنوان القالب
                  </Label>
                  <Input
                    id={`quick-wa-label-${tpl.id}`}
                    value={tpl.label}
                    onChange={(e) => {
                      const next = shownTemplates.map((item, i) =>
                        i === index ? { ...item, label: e.target.value } : item,
                      );
                      setDraftTemplates(next);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`quick-wa-body-${tpl.id}`} className="text-xs">
                    نص الرسالة
                  </Label>
                  <textarea
                    id={`quick-wa-body-${tpl.id}`}
                    rows={3}
                    value={tpl.body}
                    onChange={(e) => {
                      const next = shownTemplates.map((item, i) =>
                        i === index ? { ...item, body: e.target.value } : item,
                      );
                      setDraftTemplates(next);
                    }}
                    className="w-full rounded-md border border-input bg-card p-2 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={handleSaveTemplates}>
              حفظ القوالب
            </Button>
            {draftTemplates && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setDraftTemplates(null)}
              >
                إلغاء التعديلات
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
