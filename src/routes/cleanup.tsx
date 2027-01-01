import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n";

export const Route = createFileRoute("/cleanup")({
  head: () => ({
    meta: [
      { title: "حذف وتنظيف البيانات | نظام المخزون الذكي" },
      {
        name: "description",
        content: "حذف وتنظيف البيانات وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:title", content: "حذف وتنظيف البيانات | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "حذف وتنظيف البيانات وإدارة بياناتها في نظام المخزون الذكي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CleanupPage,
});

const scopes = [
  {
    value: "stock",
    label: "أرصدة المخزون",
    description: "حذف الأرصدة وحركات المخزون وطلبات التوريد.",
  },
  { value: "movements", label: "سجل الحركات", description: "حذف سجل حركات المخزون فقط." },
  { value: "purchases", label: "فواتير المشتريات", description: "حذف فواتير المشتريات وتفاصيلها." },
  { value: "reorders", label: "طلبات التوريد", description: "حذف طلبات التوريد." },
  { value: "backups", label: "النسخ الاحتياطية", description: "حذف النسخ الاحتياطية المحفوظة." },
  {
    value: "products",
    label: "الأصناف",
    description: "حذف الأصناف والأرصدة والحركات وفواتير المشتريات.",
  },
  {
    value: "all",
    label: "كل البيانات",
    description: "حذف الأصناف والبيانات التشغيلية والإعدادات الأساسية.",
  },
  {
    value: "warehouse",
    label: "بيانات مستودع",
    description: "حذف أرصدة وحركات وفواتير المستودع المحدد مع الإبقاء عليه.",
  },
  {
    value: "warehouse_remove",
    label: "حذف مستودع",
    description: "حذف بيانات المستودع المحدد ثم حذف المستودع نهائيًا.",
  },
] as const;

function CleanupPage() {
  const { t } = useTranslation();
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [scope, setScope] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(true);
  const [busy, setBusy] = useState(false);
  const selectedScope = scopes.find((item) => item.value === scope);
  const needsWarehouse = scope === "warehouse" || scope === "warehouse_remove";
  // النطاقات القاتلة تتطلب كتابة كلمة تأكيد صريحة قبل التنفيذ.
  const isDestructive = scope === "all" || scope === "warehouse_remove";

  useEffect(() => {
    let active = true;
    async function loadWarehouses() {
      const { data, error } = await supabase.from("warehouses").select("id, name").order("name");
      if (!active) return;
      if (error) {
        toast.error(`تعذر تحميل المستودعات: ${error.message}`);
      } else {
        setWarehouses(data ?? []);
      }
      setLoadingWarehouses(false);
    }

    void loadWarehouses();
    return () => {
      active = false;
    };
  }, []);

  async function cleanup() {
    if (!selectedScope) return;
    if (needsWarehouse && !warehouseId) {
      toast.error(t("toastSelectWarehouse"));
      return;
    }
    if (isDestructive && confirmText !== "حذف") {
      toast.error(t("toastConfirmPurge"));
      return;
    }
    const target = needsWarehouse
      ? warehouses.find((warehouse) => warehouse.id === warehouseId)?.name
      : selectedScope.label;
    if (
      !(await confirmAction({
        title: `${t("cleanupConfirm")} ${selectedScope.label}`,
        description: `${target ? `${target} — ` : ""}${t("cleanupConfirmUndo")}`,
        confirmLabel: "تأكيد التنفيذ",
        variant: "destructive",
      }))
    ) {
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.rpc("admin_purge", {
        _scope: scope,
        ...(needsWarehouse ? { _warehouse: warehouseId } : {}),
      });
      if (error) throw error;
      toast.success(t("toastCleanupSuccess"));
      if (scope === "warehouse_remove") {
        setWarehouses((items) => items.filter((warehouse) => warehouse.id !== warehouseId));
        setWarehouseId("");
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : error &&
              typeof error === "object" &&
              "message" in error &&
              typeof (error as { message?: unknown }).message === "string" &&
              (error as { message: string }).message.trim()
            ? (error as { message: string }).message
            : t("toastCleanupError");
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title={t("cleanup")}>
      <section className="mx-auto max-w-2xl space-y-5 rounded-xl bg-card p-5 shadow-card">
        <p className="text-sm text-muted-foreground">{t("cleanupDesc")}</p>
        <div className="space-y-2">
          <label className="text-sm font-medium">{t("cleanupType")}</label>
          <Select
            value={scope}
            onValueChange={(value) => {
              setScope(value);
              setWarehouseId("");
              setConfirmText("");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder={t("chooseCleanupType")} />
            </SelectTrigger>
            <SelectContent>
              {scopes.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedScope && (
            <p className="text-sm text-muted-foreground">
              {t(
                `scope${selectedScope.value.charAt(0).toUpperCase() + selectedScope.value.slice(1)}`,
              )}
            </p>
          )}
        </div>
        {needsWarehouse && (
          <div className="space-y-2">
            <label className="text-sm font-medium">{t("warehouseLabel")}</label>
            <Select
              value={warehouseId}
              onValueChange={setWarehouseId}
              disabled={loadingWarehouses || !warehouses.length}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={loadingWarehouses ? t("loadingWarehouses") : t("chooseWarehouse")}
                />
              </SelectTrigger>
              <SelectContent>
                {warehouses.map((warehouse) => (
                  <SelectItem key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {isDestructive && (
          <div className="space-y-2">
            <label htmlFor="cleanup-confirm" className="text-sm font-medium text-destructive">
              {t("confirmPurge")}
            </label>
            <Input
              id="cleanup-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={t("purgeConfirmPlaceholder")}
              autoComplete="off"
            />
          </div>
        )}
        <Button
          variant="destructive"
          onClick={cleanup}
          disabled={
            busy ||
            !selectedScope ||
            (needsWarehouse && !warehouseId) ||
            (isDestructive && confirmText !== "حذف")
          }
        >
          {busy ? t("executing") : t("executeCleanup")}
        </Button>
      </section>
      {confirmDialog}
    </AppShell>
  );
}
