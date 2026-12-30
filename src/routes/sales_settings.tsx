import { SaleWarehouseSettings } from "@/components/SaleWarehouseSettings";
import { SettingsNav } from "@/components/SettingsNav";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ShoppingCart, Printer, Loader2, Save, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DirectPrintSettingsPanel } from "@/components/sales/DirectPrintSettingsPanel";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { useInventory } from "@/hooks/use-inventory";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";

import { uniqueChannelName } from "@/lib/realtime";
import {
  DOCUMENT_FONT_PRESETS,
  PRINT_MODEL_PRESETS,
  normalizeDocumentFontKey,
  resolveDocumentFontStacks,
  type PrintModelPreset,
} from "@/lib/typography";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
export const Route = createFileRoute("/sales_settings")({
  head: () => ({
    meta: [
      { title: "إعدادات المبيعات والطباعة | نظام المخزون الذكي" },
      {
        name: "description",
        content:
          "إعدادات المبيعات الافتراضية لنقطة البيع وفاتورة المبيعات، وتخصيص طباعة السندات والفواتير.",
      },

      { property: "og:title", content: "إعدادات المبيعات والطباعة | نظام المخزون الذكي" },
      {
        property: "og:description",
        content:
          "إعدادات المبيعات الافتراضية لنقطة البيع وفاتورة المبيعات، وتخصيص طباعة السندات والفواتير.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesSettingsPage,
});

type SalesDefault = Tables<"sales_defaults">;
type PrintSetting = Tables<"print_settings">;

type SalesDefaultsForm = {
  default_tier: string;
  default_currency_code: string;
  default_payment_method: string;
  default_discount: string;
  default_tax: string;
  auto_print_receipt: boolean;
  print_printer_type: string;
  auto_add_on_scan: boolean;
};

const PAGE_TYPES: { value: string; label: string }[] = [
  { value: "quick_sales", label: "المبيعات السريعة (POS)" },
  { value: "sales_invoice", label: "فاتورة المبيعات" },
];

const PRICE_TIERS: { value: string; label: string }[] = [
  { value: "price_special", label: "سعر خاص" },
  { value: "price", label: "تجزئة" },
  { value: "price_half", label: "نصف جملة" },
  { value: "price_wholesale", label: "جملة" },
  { value: "price_bulk", label: "جملة الجملة" },
];

const PAYMENT_METHODS = ["نقدي YER", "سعودي SAR", "تحويلات شبكات محلية", "آجل"];
const PRINTER_TYPES = ["thermal", "a4", "a5", "pos", "none"];
const PAPER_SIZES = ["a4", "a5", "receipt_80", "receipt_58", "pos_58", "custom"];
const DOCUMENT_TYPES: { value: string; label: string }[] = [
  { value: "invoice", label: "فاتورة مبيعات" },
  { value: "receipt", label: "إيصال استلام" },
  { value: "voucher", label: "سند نقدي" },
  { value: "label", label: "ملصق باركود" },
  { value: "report", label: "تقرير" },
];

function labelForSize(value: string) {
  switch (value) {
    case "a4":
      return "A4";
    case "a5":
      return "A5";
    case "receipt_80":
      return "إيصال 80 مم";
    case "receipt_58":
      return "إيصال 58 مم";
    case "pos_58":
      return "POS 58 مم";
    default:
      return "مخصص";
  }
}

function labelForPrinter(value: string) {
  switch (value) {
    case "thermal":
      return "حرارية";
    case "a4":
      return "A4";
    case "a5":
      return "A5";
    case "pos":
      return "POS";
    case "network":
      return "شبكة";
    default:
      return "بدون";
  }
}

function SalesSettingsPage() {
  const { canAction, session } = useAuth();
  const { currencies, warehouses } = useInventory();
  const activeCurrencies = currencies.filter((c) => c.active);

  const [salesDefaults, setSalesDefaults] = useState<SalesDefault[]>([]);
  const [printSettings, setPrintSettings] = useState<PrintSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "direct_print" || tab === "print" || tab === "sales") return tab;
    }
    return "sales";
  });

  const [formData, setFormData] = useState<Record<string, SalesDefaultsForm>>({});

  const userId = session?.user.id ?? null;
  const loadData = useCallback(async () => {
    const cacheKey = "sales-print-settings";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<{
        salesDefaults: SalesDefault[];
        printSettings: PrintSetting[];
      }>(userId, cacheKey);
      if (!cached) return;
      setSalesDefaults(cached.salesDefaults);
      setPrintSettings(cached.printSettings);
    };
    if (!userId) {
      await loadCached();
      setLoading(false);
      return;
    }
    if (isBrowserOffline()) {
      await loadCached();
      setLoading(false);
      return;
    }
    try {
      const [sdResult, psResult] = await Promise.all([
        supabase.from("sales_defaults").select("*"),
        supabase.from("print_settings").select("*"),
      ]);
      if (isOfflineNetworkError(sdResult.error) || isOfflineNetworkError(psResult.error)) {
        await loadCached();
        setLoading(false);
        return;
      }
      const nextSd = sdResult.data ?? [];
      const nextPs = psResult.data ?? [];
      if (!sdResult.error) setSalesDefaults(nextSd);
      if (!psResult.error) setPrintSettings(nextPs);
      if (!sdResult.error && !psResult.error) {
        void writeOfflineSnapshot(userId, cacheKey, {
          salesDefaults: nextSd,
          printSettings: nextPs,
        });
      }
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadData();
    const channels = [
      supabase
        .channel(uniqueChannelName("sales-defaults"))
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "sales_defaults" },
          () => void loadData(),
        )
        .subscribe(),
      supabase
        .channel(uniqueChannelName("print-settings"))
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "print_settings" },
          () => void loadData(),
        )
        .subscribe(),
    ];
    return () => {
      channels.forEach((ch) => void supabase.removeChannel(ch));
    };
  }, [loadData]);

  useOnlineReload(() => {
    void loadData();
  });

  const getDefault = (pageType: string) => salesDefaults.find((d) => d.page_type === pageType);

  const getPrintSetting = (docType: string) =>
    printSettings.find((p) => p.document_type === docType);

  useEffect(() => {
    PAGE_TYPES.forEach((pt) => {
      const d = salesDefaults.find((x) => x.page_type === pt.value);
      if (d && !formData[pt.value]) {
        setFormData((prev) => ({
          ...prev,
          [pt.value]: {
            default_tier: d.default_tier,
            default_currency_code: d.default_currency_code,
            default_payment_method: d.default_payment_method,
            default_discount: String(d.default_discount),
            default_tax: String(d.default_tax),
            auto_print_receipt: d.auto_print_receipt,
            print_printer_type: d.print_printer_type ?? "",
            auto_add_on_scan:
              (d as SalesDefault & { auto_add_on_scan?: boolean }).auto_add_on_scan ?? true,
          },
        }));
      }
    });
  }, [salesDefaults, formData]);

  async function saveSalesDefaults(pageType: string) {
    if (!canAction("settings.manage")) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ إعدادات المبيعات"));
      return;
    }
    const data = formData[pageType];
    if (!data) return;

    setBusy(true);
    try {
      const { error } = await (
        supabase.rpc as unknown as (
          name: string,
          args: Record<string, unknown>,
        ) => Promise<{ error: { message: string } | null }>
      )("save_sales_defaults", {
        _page_type: pageType,
        _default_tier: data.default_tier,
        _default_currency_code: data.default_currency_code,
        _default_payment_method: data.default_payment_method,
        _default_discount: Number(data.default_discount),
        _default_tax: Number(data.default_tax),
        _auto_print_receipt: data.auto_print_receipt,
        _print_printer_type: data.print_printer_type || "",
        _auto_add_on_scan: data.auto_add_on_scan,
      });
      if (error) throw error;
      toast.success(`تم حفظ إعدادات المبيعات لصفحة ${pageType}`);
      void loadData();
    } catch (error) {
      toast.error(`تعذر حفظ الإعدادات: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function savePrintSetting(docType: string) {
    if (!canAction("settings.manage")) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ إعدادات الطباعة"));
      return;
    }
    const p = getPrintSetting(docType);
    if (!p) return;

    setBusy(true);
    try {
      const pAny = p as PrintSetting & {
        show_cashier_name?: boolean;
        show_customer_balance?: boolean;
        show_tasqit?: boolean;
        marketing_mode?: string;
      };
      const { error } = await supabase.rpc("save_print_settings", {
        _document_type: docType,
        _paper_size: p.paper_size,
        _orientation: p.orientation,
        _margin_top: p.margin_top,
        _margin_bottom: p.margin_bottom,
        _margin_left: p.margin_left,
        _margin_right: p.margin_right,
        _font_family: p.font_family,
        _font_size: p.font_size,
        _primary_color: p.primary_color,
        _secondary_color: p.secondary_color,
        _accent_color: p.accent_color,
        _show_logo: p.show_logo,
        _show_shop_name: p.show_shop_name,
        _show_shop_address: p.show_shop_address,
        _show_shop_phone: p.show_shop_phone,
        _show_customer_info: p.show_customer_info,
        _show_items_table: p.show_items_table,
        _show_totals: p.show_totals,
        _show_tax: p.show_tax,
        _show_discount: p.show_discount,
        _show_payment_method: p.show_payment_method,
        _show_date_time: p.show_date_time,
        _show_qr_code: p.show_qr_code,
        _show_barcode: p.show_barcode,
        _show_footer: p.show_footer,
        _footer_text: p.footer_text || "",
        _printer_type: p.printer_type || "",
        _copies: p.copies,
        _show_cashier_name: pAny.show_cashier_name ?? true,
        _show_customer_balance: pAny.show_customer_balance ?? false,
        _show_tasqit: pAny.show_tasqit ?? false,
        _marketing_mode: pAny.marketing_mode ?? "footer",
      });
      if (error) throw error;
      toast.success(`تم حفظ إعدادات طباعة ${docType}`);
      void loadData();
    } catch (error) {
      toast.error(`تعذر حفظ إعدادات الطباعة: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  const updateFormField = useCallback(
    (
      pageType: string,
      key: keyof SalesDefaultsForm,
      value: SalesDefaultsForm[keyof SalesDefaultsForm],
    ) => {
      setFormData((prev) => {
        const current = prev[pageType];
        if (!current) return prev;
        return { ...prev, [pageType]: { ...current, [key]: value } };
      });
    },
    [],
  );

  const updatePrintField = useCallback(
    (docType: string, key: keyof PrintSetting, value: string | number | boolean | null) => {
      setPrintSettings((prev) =>
        prev.map((s) => (s.document_type === docType ? { ...s, [key]: value } : s)),
      );
    },
    [],
  );

  const applyPrintModel = useCallback((docType: string, model: PrintModelPreset) => {
    setPrintSettings((prev) =>
      prev.map((s) =>
        s.document_type === docType
          ? {
              ...s,
              font_family: model.fontFamily,
              font_size: model.fontSize,
              paper_size: model.paperSize,
              orientation: model.orientation,
              printer_type: model.printerType,
              primary_color: model.primaryColor,
              secondary_color: model.secondaryColor,
              accent_color: model.accentColor,
            }
          : s,
      ),
    );
    toast.success(`تم تطبيق نموذج الطباعة: ${model.name}`);
  }, []);

  return (
    <AppShell title="إعدادات المبيعات والطباعة" roles={["storekeeper"]}>
      <SettingsNav current="/sales_settings" />
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg">إعدادات المبيعات والطباعة</h2>
            <p className="text-sm text-muted-foreground">
              فصل إعدادات المبيعات الافتراضية بين نقطة البيع وفاتورة المبيعات، وتخصيص طباعة السندات
              والفواتير (الحجم، الخط، الألوان، الحقول الظاهرة، ونوع الطابعة).
            </p>
          </div>
        </div>

        {session?.user.id && canAction("settings.manage") && (
          <SaleWarehouseSettings owner={session.user.id} warehouses={warehouses} />
        )}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="flex-wrap">
            <TabsTrigger value="sales">
              <ShoppingCart className="size-4 mr-2" /> إعدادات المبيعات الافتراضية
            </TabsTrigger>
            <TabsTrigger value="print">
              <Printer className="size-4 mr-2" /> إعدادات الطباعة
            </TabsTrigger>
            <TabsTrigger value="direct_print">
              <Zap className="size-4 mr-2" /> الطباعة المباشرة لكل شاشة
            </TabsTrigger>
          </TabsList>

          <TabsContent value="sales">
            <div className="mt-4 space-y-4">
              {PAGE_TYPES.map((pt) => {
                const d = getDefault(pt.value);
                const fd = formData[pt.value] || {
                  default_tier: d?.default_tier ?? "price",
                  default_currency_code: d?.default_currency_code ?? "YER",
                  default_payment_method: d?.default_payment_method ?? "نقدي YER",
                  default_discount: d?.default_discount?.toString() ?? "0",
                  default_tax: d?.default_tax?.toString() ?? "0",
                  auto_print_receipt: d?.auto_print_receipt ?? false,
                  print_printer_type: d?.print_printer_type ?? "",
                  auto_add_on_scan: d?.auto_add_on_scan ?? true,
                };
                return (
                  <div key={pt.value} className="rounded-xl bg-card p-5 shadow-card space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold">{pt.label}</h3>
                        <p className="text-sm text-muted-foreground">
                          الإعدادات الافتراضية التي تُطبق تلقائياً عند فتح هذه الصفحة.
                        </p>
                      </div>
                      <Button
                        onClick={() => void saveSalesDefaults(pt.value)}
                        disabled={busy || !canAction("settings.manage")}
                      >
                        {busy ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Save className="size-4" />
                        )}
                        حفظ الإعدادات
                      </Button>
                    </div>
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="space-y-2">
                        <Label>السعر الافتراضي</Label>
                        <Select
                          value={fd.default_tier}
                          onValueChange={(v) => updateFormField(pt.value, "default_tier", v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PRICE_TIERS.map((t) => (
                              <SelectItem key={t.value} value={t.value}>
                                {t.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>العملة الافتراضية</Label>
                        <Select
                          value={fd.default_currency_code}
                          onValueChange={(v) =>
                            updateFormField(pt.value, "default_currency_code", v)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {activeCurrencies.map((c) => (
                              <SelectItem key={c.code} value={c.code}>
                                {c.name} ({c.code})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>طريقة الدفع الافتراضية</Label>
                        <Select
                          value={fd.default_payment_method}
                          onValueChange={(v) =>
                            updateFormField(pt.value, "default_payment_method", v)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PAYMENT_METHODS.map((m) => (
                              <SelectItem key={m} value={m}>
                                {m}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>الخصم الافتراضي (%)</Label>
                        <Input
                          type="number"
                          step="any"
                          min="0"
                          value={fd.default_discount}
                          onChange={(e) =>
                            updateFormField(pt.value, "default_discount", e.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>الضريبة الافتراضية (%)</Label>
                        <Input
                          type="number"
                          step="any"
                          min="0"
                          value={fd.default_tax}
                          onChange={(e) => updateFormField(pt.value, "default_tax", e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>طباعة الإيصال تلقائياً</Label>
                        <Checkbox
                          checked={fd.auto_print_receipt}
                          onCheckedChange={(v) =>
                            updateFormField(pt.value, "auto_print_receipt", v)
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>نوع الطابعة</Label>
                        <Select
                          value={fd.print_printer_type}
                          onValueChange={(v) => updateFormField(pt.value, "print_printer_type", v)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="اختر نوع الطابعة" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">افتراضي</SelectItem>
                            {PRINTER_TYPES.map((t) => (
                              <SelectItem key={t} value={t}>
                                {labelForPrinter(t)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>إضافة تلقائية عند المسح/الاختيار</Label>
                        <Checkbox
                          checked={fd.auto_add_on_scan}
                          onCheckedChange={(v) =>
                            updateFormField(pt.value, "auto_add_on_scan", Boolean(v))
                          }
                        />
                      </div>
                    </div>
                    <div className="mt-3 p-3 rounded-lg bg-muted/50 text-sm text-muted-foreground">
                      <p>
                        {pt.value === "quick_sales"
                          ? "هذه الإعدادات تُطبّق على صفحة المبيعات السريعة (نقطة البيع)."
                          : "هذه الإعدادات تُطبّق على صفحة فاتورة المبيعات التفصيلية."}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="print">
            <div className="mt-4 space-y-4">
              {DOCUMENT_TYPES.map((dt) => {
                const p = getPrintSetting(dt.value);
                if (!p) return null;
                return (
                  <div key={dt.value} className="rounded-xl bg-card p-5 shadow-card space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold">{dt.label}</h3>
                        <p className="text-sm text-muted-foreground">
                          تخصيص طباعة {dt.label} (الحجم، الاتجاه، الهوامش، الخط، الألوان، الحقول
                          الظاهرة، الطابعة).
                        </p>
                      </div>
                      <Button
                        onClick={() => void savePrintSetting(dt.value)}
                        disabled={busy || !canAction("settings.manage")}
                      >
                        {busy ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Save className="size-4" />
                        )}
                        حفظ الإعدادات
                      </Button>
                    </div>

                    <div className="space-y-2 rounded-lg border border-border/80 bg-muted/25 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                        <span>أفضل نماذج الطباعة الجاهزة</span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {PRINT_MODEL_PRESETS.map((model) => {
                          const isCurrent =
                            normalizeDocumentFontKey(p.font_family) === model.fontFamily &&
                            p.paper_size === model.paperSize &&
                            Number(p.font_size) === model.fontSize;
                          return (
                            <button
                              key={model.id}
                              type="button"
                              onClick={() => applyPrintModel(dt.value, model)}
                              className={`flex flex-col gap-1 rounded-lg border p-2 text-start text-xs transition-colors ${
                                isCurrent
                                  ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                                  : "border-border bg-card hover:bg-muted/50"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="font-bold text-foreground truncate">
                                  {model.name}
                                </span>
                                <span
                                  className="size-2.5 shrink-0 rounded-full border border-black/15"
                                  style={{ backgroundColor: model.accentColor }}
                                  aria-hidden="true"
                                />
                              </div>
                              <span
                                className="text-[11px] text-muted-foreground line-clamp-2"
                                style={{
                                  fontFamily: resolveDocumentFontStacks(model.fontFamily).sans,
                                }}
                              >
                                {model.subtitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="space-y-2">
                        <Label>حجم الورق</Label>
                        <Select
                          value={p.paper_size}
                          onValueChange={(v) => updatePrintField(dt.value, "paper_size", v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PAPER_SIZES.map((s) => (
                              <SelectItem key={s} value={s}>
                                {labelForSize(s)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>اتجاه الورق</Label>
                        <Select
                          value={p.orientation}
                          onValueChange={(v) => updatePrintField(dt.value, "orientation", v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="portrait">عمودي</SelectItem>
                            <SelectItem value="landscape">أفقي</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <label>نوع الطابعة</label>
                        <Select
                          value={p.printer_type ?? ""}
                          onValueChange={(v) =>
                            updatePrintField(dt.value, "printer_type", v || null)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">افتراضي</SelectItem>
                            {PRINTER_TYPES.map((t) => (
                              <SelectItem key={t} value={t}>
                                {labelForPrinter(t)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="space-y-2">
                        <Label>حجم الخط</Label>
                        <Input
                          type="number"
                          step="1"
                          min="8"
                          max="72"
                          value={String(p.font_size)}
                          onChange={(e) =>
                            updatePrintField(dt.value, "font_size", Number(e.target.value))
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>نوع الخط</Label>
                        <Select
                          value={normalizeDocumentFontKey(p.font_family)}
                          onValueChange={(v) => updatePrintField(dt.value, "font_family", v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {DOCUMENT_FONT_PRESETS.map((font) => (
                              <SelectItem key={font.value} value={font.value}>
                                {font.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p
                          className="rounded border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground"
                          style={{ fontFamily: resolveDocumentFontStacks(p.font_family).sans }}
                        >
                          معاينة الطباعة: فاتورة مبيعات #1042 —{" "}
                          <span className="font-mono font-semibold text-foreground">250.00</span>
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label>عدد النسخ</Label>
                        <Input
                          type="number"
                          step="1"
                          min="1"
                          max="10"
                          value={String(p.copies)}
                          onChange={(e) =>
                            updatePrintField(dt.value, "copies", Number(e.target.value))
                          }
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h4 className="font-semibold">الألوان</h4>
                      <div className="grid gap-3 md:grid-cols-3">
                        <div className="space-y-1">
                          <Label>اللون الأساسي</Label>
                          <Input
                            type="color"
                            value={p.primary_color}
                            onChange={(e) =>
                              updatePrintField(dt.value, "primary_color", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>اللون الثانوي</Label>
                          <Input
                            type="color"
                            value={p.secondary_color}
                            onChange={(e) =>
                              updatePrintField(dt.value, "secondary_color", e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>لون التمييز</Label>
                          <Input
                            type="color"
                            value={p.accent_color}
                            onChange={(e) =>
                              updatePrintField(dt.value, "accent_color", e.target.value)
                            }
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h4 className="font-semibold">الحقول الظاهرة</h4>
                      <div className="grid gap-2 md:grid-cols-4">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_logo}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_logo", v)}
                          />
                          <span className="text-sm">الشعار</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_shop_name}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_shop_name", v)}
                          />
                          <span className="text-sm">اسم المحل</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_shop_address}
                            onCheckedChange={(v) =>
                              updatePrintField(dt.value, "show_shop_address", v)
                            }
                          />
                          <span className="text-sm">عنوان المحل</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_shop_phone}
                            onCheckedChange={(v) =>
                              updatePrintField(dt.value, "show_shop_phone", v)
                            }
                          />
                          <span className="text-sm">هاتف المحل</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_customer_info}
                            onCheckedChange={(v) =>
                              updatePrintField(dt.value, "show_customer_info", v)
                            }
                          />
                          <span className="text-sm">معلومات العميل</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_items_table}
                            onCheckedChange={(v) =>
                              updatePrintField(dt.value, "show_items_table", v)
                            }
                          />
                          <span className="text-sm">جدول الأصناف</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_totals}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_totals", v)}
                          />
                          <span className="text-sm">المجموع</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_tax}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_tax", v)}
                          />
                          <span className="text-sm">الضريبة</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_discount}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_discount", v)}
                          />
                          <span className="text-sm">الخصم</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_payment_method}
                            onCheckedChange={(v) =>
                              updatePrintField(dt.value, "show_payment_method", v)
                            }
                          />
                          <span className="text-sm">طريقة الدفع</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_date_time}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_date_time", v)}
                          />
                          <span className="text-sm">التاريخ والوقت</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_qr_code}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_qr_code", v)}
                          />
                          <span className="text-sm">رمز الاستجابة السريعة</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_barcode}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_barcode", v)}
                          />
                          <span className="text-sm">الباركود</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={p.show_footer}
                            onCheckedChange={(v) => updatePrintField(dt.value, "show_footer", v)}
                          />
                          <span className="text-sm">التذييل</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={Boolean(
                              (p as unknown as { show_cashier_name?: boolean }).show_cashier_name ??
                              true,
                            )}
                            onCheckedChange={(v) =>
                              updatePrintField(dt.value, "show_cashier_name" as never, v as never)
                            }
                          />
                          <span className="text-sm">عرض اسم الكاشير</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={Boolean(
                              (p as unknown as { show_customer_balance?: boolean })
                                .show_customer_balance,
                            )}
                            onCheckedChange={(v) =>
                              updatePrintField(
                                dt.value,
                                "show_customer_balance" as never,
                                v as never,
                              )
                            }
                          />
                          <span className="text-sm">عرض رصيد العميل</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={Boolean(
                              (p as unknown as { show_tasqit?: boolean }).show_tasqit,
                            )}
                            onCheckedChange={(v) =>
                              updatePrintField(dt.value, "show_tasqit" as never, v as never)
                            }
                          />
                          <span className="text-sm">عرض التقسيط (تسقيط)</span>
                        </div>
                        <div className="space-y-2 pt-2">
                          <Label>وضع التسويق</Label>
                          <Select
                            value={String(
                              (p as unknown as { marketing_mode?: string }).marketing_mode ??
                                "footer",
                            )}
                            onValueChange={(v) =>
                              updatePrintField(dt.value, "marketing_mode" as never, v as never)
                            }
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="footer">أسفل المستند</SelectItem>
                              <SelectItem value="header">أعلى المستند</SelectItem>
                              <SelectItem value="none">بدون</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label>نص التذييل</Label>
                        <Input
                          value={p.footer_text ?? ""}
                          onChange={(e) =>
                            updatePrintField(dt.value, "footer_text", e.target.value || null)
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="direct_print">
            <DirectPrintSettingsPanel userId={userId} />
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}
