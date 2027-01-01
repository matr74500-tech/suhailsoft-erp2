import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { SettingsNav } from "@/components/SettingsNav";
import { AppShell } from "@/components/AppShell";
import { BarcodeSvg } from "@/components/BarcodeSvg";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_BARCODE_LABEL_SETTING,
  buildSaveBarcodeLabelSettingsPayload,
  normalizeBarcodeLabelSetting,
  type BarcodeLabelSetting,
} from "@/lib/barcode-label-settings";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

import { uniqueChannelName } from "@/lib/realtime";

export const Route = createFileRoute("/barcode_labels")({
  head: () => ({
    meta: [
      { title: "إعدادات ملصقات الباركود | نظام المخزون الذكي" },
      {
        name: "description",
        content:
          "تخصيص طباعة ملصقات الباركود (الاسم، السعر، رقم الهاتف، الأبعاد، الحقول الظاهرة، نوع الطابعة).",
      },
      { property: "og:title", content: "إعدادات ملصقات الباركود | نظام المخزون الذكي" },
      {
        property: "og:description",
        content:
          "تخصيص طباعة ملصقات الباركود (الاسم، السعر، رقم الهاتف، الأبعاد، الحقول الظاهرة، نوع الطابعة).",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BarcodeLabelSettingsPage,
});

const NAME_FIELDS: { value: string; label: string }[] = [
  { value: "name", label: "اسم الصنف" },
  { value: "code", label: "كود الصنف" },
  { value: "model_no", label: "رقم الموديل" },
];

const PRICE_SOURCES: { value: string; label: string }[] = [
  { value: "category", label: "سعر الفئة" },
  { value: "manual", label: "سعر مخصص" },
  { value: "none", label: "بدون سعر" },
];

const PRICE_CATEGORIES: { value: string; label: string }[] = [
  { value: "price_special", label: "سعر خاص" },
  { value: "price", label: "تجزئة" },
  { value: "price_half", label: "نصف جملة" },
  { value: "price_wholesale", label: "جملة" },
  { value: "price_bulk", label: "جملة الجملة" },
];

const PRINTER_TYPES: { value: string; label: string }[] = [
  { value: "thermal", label: "حرارية" },
  { value: "a4", label: "A4" },
  { value: "a5", label: "A5" },
  { value: "pos", label: "POS" },
  { value: "none", label: "بدون" },
];

function BarcodeLabelSettingsPage() {
  const { canAction, session } = useAuth();
  const userId = session?.user.id;
  const canManage = canAction("settings.manage") || canAction("barcode_labels.manage");
  const [setting, setSetting] = useState<BarcodeLabelSetting | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const cached = await readOfflineSnapshot<BarcodeLabelSetting>(userId, "barcode-label-settings");
    if (cached) {
      setSetting(normalizeBarcodeLabelSetting(cached));
      setLoading(false);
    }
    if (isBrowserOffline()) {
      setSetting((prev) => prev ?? DEFAULT_BARCODE_LABEL_SETTING);
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("barcode_label_settings")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (!error) {
        const normalized = normalizeBarcodeLabelSetting(data);
        setSetting(normalized);
        if (data) void writeOfflineSnapshot(userId, "barcode-label-settings", normalized);
      } else {
        setSetting((prev) => prev ?? DEFAULT_BARCODE_LABEL_SETTING);
      }
    } catch {
      setSetting((prev) => prev ?? DEFAULT_BARCODE_LABEL_SETTING);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadData();
    const onOnline = () => void loadData();
    window.addEventListener("online", onOnline);
    const channel = supabase
      .channel(uniqueChannelName("barcode-label-settings"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "barcode_label_settings" },
        () => void loadData(),
      )
      .subscribe();
    return () => {
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [loadData]);

  async function saveSetting() {
    if (!setting || !canManage) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
      return;
    }
    if (isBrowserOffline()) {
      void writeOfflineSnapshot(userId, "barcode-label-settings", setting);
      toast.error(offlineActionMessage("حفظ إعدادات ملصقات الباركود"));
      return;
    }
    setBusy(true);
    try {
      const payload = buildSaveBarcodeLabelSettingsPayload(setting);
      const { error } = await supabase.rpc("save_barcode_label_settings", payload);
      if (error) throw error;
      const savedSetting = normalizeBarcodeLabelSetting({
        ...setting,
        phone: payload._phone ?? "",
        price_category: payload._price_category,
        custom_price: payload._custom_price,
        printer_type: payload._printer_type,
      });
      setSetting(savedSetting);
      void writeOfflineSnapshot(userId, "barcode-label-settings", savedSetting);
      toast.success("تم حفظ إعدادات ملصقات الباركود");
      void loadData();
    } catch (error) {
      toast.error(
        isOfflineNetworkError(error)
          ? offlineActionMessage("حفظ إعدادات ملصقات الباركود")
          : `تعذر الحفظ: ${errorMessage(error)}`,
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading || !setting) {
    return (
      <AppShell title="إعدادات ملصقات الباركود" roles={["storekeeper"]}>
        <SettingsNav current="/barcode_labels" />
        <div className="flex items-center justify-center py-10">
          <Loader2 className="size-8 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  const isNoPrice = setting.price_source === "none";
  const previewSampleName =
    setting.product_name_field === "code"
      ? "ELC-0042"
      : setting.product_name_field === "model_no"
        ? "MOD-X20"
        : "شاحن سريع 20 واط";
  const previewPrice =
    setting.price_source === "none"
      ? null
      : setting.price_source === "manual"
        ? (setting.custom_price ?? 0)
        : 1500;

  return (
    <AppShell title="إعدادات ملصقات الباركود" roles={["storekeeper"]}>
      <SettingsNav current="/barcode_labels" />
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg">إعدادات ملصقات الباركود</h2>
            <p className="text-sm text-muted-foreground">
              تخصيص طباعة ملصقات الباركود (الاسم المعروض، مصدر السعر، رقم الهاتف الاختياري، الأبعاد،
              الحقول الظاهرة، ونوع الطابعة).
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void saveSetting();
          }}
          className="rounded-xl bg-card p-6 shadow-card space-y-5"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="barcode-label-shop-name">اسم المحل (يُطبع على الملصق)</Label>
              <Input
                id="barcode-label-shop-name"
                value={setting.shop_name}
                onChange={(e) => setSetting({ ...setting, shop_name: e.target.value })}
                placeholder="مثال: متجر النور"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-phone">رقم الهاتف (اختياري)</Label>
              <Input
                id="barcode-label-phone"
                dir="ltr"
                value={setting.phone ?? ""}
                onChange={(e) => setSetting({ ...setting, phone: e.target.value })}
                placeholder="777123456"
              />
              <p className="text-xs text-muted-foreground">
                يظهر كسطر إضافي على الملصق عند إدخاله، ويُخفى تلقائياً إذا تُرك فارغاً.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-name-field">حقل الاسم المعروض</Label>
              <Select
                value={setting.product_name_field}
                onValueChange={(v) => setSetting({ ...setting, product_name_field: v })}
              >
                <SelectTrigger id="barcode-label-name-field">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NAME_FIELDS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-price-source">مصدر السعر</Label>
              <Select
                value={setting.price_source}
                onValueChange={(v) =>
                  setSetting({
                    ...setting,
                    price_source: v,
                    ...(v === "none" ? { price_category: null, custom_price: null } : {}),
                  })
                }
              >
                <SelectTrigger id="barcode-label-price-source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRICE_SOURCES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isNoPrice && (
                <p className="text-xs text-muted-foreground">
                  سيتم إخفاء السعر من ملصقات الباركود المطبوعة.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-price-category">فئة السعر</Label>
              <Select
                disabled={isNoPrice || setting.price_source === "manual"}
                value={setting.price_category ?? ""}
                onValueChange={(v) => setSetting({ ...setting, price_category: v || null })}
              >
                <SelectTrigger id="barcode-label-price-category">
                  <SelectValue placeholder={isNoPrice ? "معطل (بدون سعر)" : "اختر فئة السعر"} />
                </SelectTrigger>
                <SelectContent>
                  {PRICE_CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-custom-price">السعر المخصص</Label>
              <Input
                id="barcode-label-custom-price"
                type="number"
                step="any"
                min="0"
                disabled={isNoPrice || setting.price_source === "category"}
                placeholder={isNoPrice ? "معطل (بدون سعر)" : "0"}
                value={setting.custom_price === null ? "" : String(setting.custom_price)}
                onChange={(e) =>
                  setSetting({
                    ...setting,
                    custom_price: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-title">عنوان الملصق</Label>
              <Input
                id="barcode-label-title"
                value={setting.title}
                onChange={(e) => setSetting({ ...setting, title: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-printer-type">نوع الطابعة</Label>
              <Select
                value={setting.printer_type ?? ""}
                onValueChange={(v) => setSetting({ ...setting, printer_type: v || null })}
              >
                <SelectTrigger id="barcode-label-printer-type">
                  <SelectValue placeholder="اختر نوع الطابعة" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">افتراضي</SelectItem>
                  {PRINTER_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-width-mm">عرض الملصق (مم)</Label>
              <Input
                id="barcode-label-width-mm"
                type="number"
                step="any"
                min="1"
                value={String(setting.label_width_mm)}
                onChange={(e) => setSetting({ ...setting, label_width_mm: Number(e.target.value) })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-height-mm">ارتفاع الملصق (مم)</Label>
              <Input
                id="barcode-label-height-mm"
                type="number"
                step="any"
                min="1"
                value={String(setting.label_height_mm)}
                onChange={(e) =>
                  setSetting({ ...setting, label_height_mm: Number(e.target.value) })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode-label-per-page">عدد الملصقات في الصفحة</Label>
              <Input
                id="barcode-label-per-page"
                type="number"
                step="1"
                min="1"
                max="100"
                value={String(setting.labels_per_page)}
                onChange={(e) =>
                  setSetting({ ...setting, labels_per_page: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="font-semibold">الحقول الظاهرة</h4>
            <div className="grid gap-2 md:grid-cols-3">
              <label htmlFor="barcode-show-logo" className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  id="barcode-show-logo"
                  checked={Boolean(setting.show_logo)}
                  onCheckedChange={(v) => setSetting({ ...setting, show_logo: Boolean(v) })}
                />
                <span className="text-sm">الشعار</span>
              </label>
              <label
                htmlFor="barcode-show-image"
                className="flex items-center gap-2 cursor-pointer"
              >
                <Checkbox
                  id="barcode-show-image"
                  checked={Boolean(setting.show_barcode_image)}
                  onCheckedChange={(v) =>
                    setSetting({ ...setting, show_barcode_image: Boolean(v) })
                  }
                />
                <span className="text-sm">صورة الباركود</span>
              </label>
              <label htmlFor="barcode-show-qr" className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  id="barcode-show-qr"
                  checked={Boolean(setting.show_qr_code)}
                  onCheckedChange={(v) => setSetting({ ...setting, show_qr_code: Boolean(v) })}
                />
                <span className="text-sm">رمز الاستجابة السريعة</span>
              </label>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-2">
            <div className="text-xs font-semibold text-muted-foreground">معاينة تقريبية للملصق</div>
            <div
              data-testid="barcode-label-settings-preview"
              className="mx-auto flex flex-col items-center justify-between rounded border border-dashed border-border bg-white p-2 text-center text-black shadow-sm"
              style={{
                width: `${Math.max(196, Math.min(280, (setting.label_width_mm || 50) * 3.8))}px`,
                minHeight: `${Math.max(108, Math.min(180, (setting.label_height_mm || 30) * 3.6))}px`,
              }}
            >
              {setting.shop_name.trim() && (
                <div className="w-full truncate border-b border-gray-300 pb-0.5 text-[10px] font-bold">
                  {setting.shop_name.trim()}
                </div>
              )}
              {(setting.phone ?? "").trim() && (
                <div className="w-full truncate text-[9px] font-semibold text-gray-700" dir="ltr">
                  {setting.phone.trim()}
                </div>
              )}
              {setting.title.trim() && (
                <div className="w-full truncate text-[9px] text-gray-600">
                  {setting.title.trim()}
                </div>
              )}
              <div className="w-full truncate text-[11px] font-bold">{previewSampleName}</div>
              {setting.show_barcode_image ? (
                <div className="my-0.5 flex items-center justify-center max-w-full">
                  <BarcodeSvg value="6281000000014" height={28} width={1.2} fontSize={9} />
                </div>
              ) : (
                <div className="font-mono text-[10px] text-gray-700" dir="ltr">
                  6281000000014
                </div>
              )}
              {previewPrice !== null && (
                <div className="w-full border-t border-gray-300 pt-0.5 text-[11px] font-extrabold">
                  {Number(previewPrice).toLocaleString("en-US")}
                </div>
              )}
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button type="submit" disabled={busy || !canManage}>
              {busy ? (
                <Loader2 className="size-4 animate-spin ml-2" />
              ) : (
                <Save className="size-4 ml-2" />
              )}
              حفظ الإعدادات
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
