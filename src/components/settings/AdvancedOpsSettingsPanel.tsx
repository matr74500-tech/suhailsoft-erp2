import { Link } from "@tanstack/react-router";
import {
  Brain,
  CheckCircle2,
  ExternalLink,
  Gift,
  MessageSquare,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  ADVANCED_OPS_CATALOG,
  useAdvancedOpsSettings,
  type AdvancedOpsKey,
} from "@/lib/advanced-ops-settings";
import { cn } from "@/lib/utils";
import type { FileRouteTypes } from "@/routeTree.gen";

const FEATURE_ICONS: Record<AdvancedOpsKey, typeof Brain> = {
  aiDemandForecast: Brain,
  loyaltyRewardsProgram: Gift,
  autoWhatsAppAlerts: MessageSquare,
  branchProfitabilityAnalysis: TrendingUp,
};

export function AdvancedOpsSettingsPanel({ userId }: { userId?: string | null | undefined }) {
  const { settings, setFeature, setAll } = useAdvancedOpsSettings(userId);

  const activeCount = ADVANCED_OPS_CATALOG.filter((item) => settings[item.key]).length;

  const handleToggle = (key: AdvancedOpsKey, enabled: boolean, title: string) => {
    setFeature(key, enabled);
    toast.success(enabled ? `تم تفعيل: ${title}` : `تم إيقاف: ${title}`);
  };

  return (
    <div className="mt-4 space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">
              إعدادات الميزات والعمليات المتقدمة
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            تفعيل أو إيقاف ميزات التحليلات الذكية، برنامج الولاء، وتنبيهات واتساب اختيارياً (
            {activeCount} من {ADVANCED_OPS_CATALOG.length} مفعّلة).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setAll(true);
              toast.success("تم تفعيل جميع الميزات المتقدمة");
            }}
            disabled={activeCount === ADVANCED_OPS_CATALOG.length}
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
              toast.info("تم إيقاف جميع الميزات المتقدمة");
            }}
            disabled={activeCount === 0}
          >
            إيقاف الكل
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {ADVANCED_OPS_CATALOG.map((item) => {
          const Icon = FEATURE_ICONS[item.key];
          const enabled = settings[item.key];
          const switchId = `advanced-ops-${item.key}`;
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
    </div>
  );
}
