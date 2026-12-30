import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, Printer, RotateCcw, Usb, Zap, ZapOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildStyledSalesDocumentHtml,
  buildStyledThermalReceiptHtml,
  connectDirectThermalPrinter,
  DIRECT_PRINT_CHANGED_EVENT,
  disconnectDirectThermalPrinter,
  executeDirectPrint,
  hasConnectedSerialPrinter,
  isWebSerialSupported,
  labelForDirectChannel,
  labelForDirectPaper,
  loadAllScreenPrintConfigs,
  resetScreenPrintConfig,
  SALES_SCREEN_CATALOG,
  SALES_SCREEN_KEYS,
  saveScreenPrintConfig,
  type DirectPrintChannel,
  type DirectPrintFontScale,
  type DirectPrintPaperFormat,
  type SalesScreenKey,
  type ScreenPrintConfig,
} from "@/lib/direct-print";
import type { DocumentBranding } from "@/lib/document-branding";
import { cn } from "@/lib/utils";

type DirectPrintSettingsPanelProps = {
  userId?: string | null | undefined;
  branding?: DocumentBranding | undefined;
};

const DEFAULT_BRANDING: DocumentBranding = {
  businessName: "متجري",
  businessActivity: "نظام المخزون والمبيعات",
  address: null,
  phone: null,
  logoUrl: null,
  marketingSlogan: "شكراً لتعاملكم معنا",
};

export function DirectPrintSettingsPanel({ userId, branding }: DirectPrintSettingsPanelProps) {
  const [selectedScreen, setSelectedScreen] = useState<SalesScreenKey>("quick");
  const [configs, setConfigs] = useState<Record<SalesScreenKey, ScreenPrintConfig>>(() =>
    loadAllScreenPrintConfigs(userId),
  );
  const [serialConnected, setSerialConnected] = useState(() => hasConnectedSerialPrinter());
  const [serialBusy, setSerialBusy] = useState(false);

  useEffect(() => {
    setConfigs(loadAllScreenPrintConfigs(userId));
    const sync = () => setConfigs(loadAllScreenPrintConfigs(userId));
    window.addEventListener(DIRECT_PRINT_CHANGED_EVENT, sync);
    return () => window.removeEventListener(DIRECT_PRINT_CHANGED_EVENT, sync);
  }, [userId]);

  const currentMeta = SALES_SCREEN_CATALOG[selectedScreen];
  const currentConfig = configs[selectedScreen];

  function patchSelected(patch: Partial<ScreenPrintConfig>) {
    const next = saveScreenPrintConfig(userId, selectedScreen, patch);
    setConfigs((prev) => ({ ...prev, [selectedScreen]: next }));
  }

  async function handleConnectSerial() {
    setSerialBusy(true);
    try {
      await connectDirectThermalPrinter();
      setSerialConnected(hasConnectedSerialPrinter());
      patchSelected({ channel: "usb_serial", directPrintEnabled: true });
      toast.success("تم ربط الطابعة الحرارية عبر USB / Serial بنجاح");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر الاتصال بالطابعة المباشرة");
    } finally {
      setSerialBusy(false);
    }
  }

  async function handleDisconnectSerial() {
    setSerialBusy(true);
    try {
      await disconnectDirectThermalPrinter();
      setSerialConnected(false);
      toast.success("تم فصل الطابعة الحرارية");
    } finally {
      setSerialBusy(false);
    }
  }

  async function handleTestScreenPrint() {
    const activeBranding = branding ?? DEFAULT_BRANDING;
    const isThermal =
      currentConfig.paperFormat === "thermal_80" || currentConfig.paperFormat === "thermal_58";
    const sampleItems = [
      { name: "صنف اختبار الطباعة 1", quantity: 2, total: 1200, location: "A-01" },
      { name: "صنف اختبار الطباعة 2", quantity: 1, total: 650, location: "B-03" },
    ];
    const html = isThermal
      ? buildStyledThermalReceiptHtml(
          {
            title: `اختبار ${currentMeta.label}`,
            number: "SAMPLE-100",
            customer: "عميل نقدي",
            branding: activeBranding,
            items: sampleItems,
            totals: [{ label: "الإجمالي", value: "1,850.00", bold: true }],
            notes: "اختبار تنسيق الطباعة المباشرة لهذه الشاشة.",
          },
          currentConfig,
          "الكاشير",
        )
      : buildStyledSalesDocumentHtml(
          {
            title: `اختبار ${currentMeta.label}`,
            number: "SAMPLE-100",
            branding: activeBranding,
            metaItems: [
              { label: "الشاشة", value: currentMeta.label },
              { label: "العميل", value: "عميل نقدي" },
              { label: "المقاس", value: labelForDirectPaper(currentConfig.paperFormat) },
            ],
            columns: [
              { label: "#", align: "center" },
              { label: "الصنف", align: "right" },
              { label: "الرف", align: "center" },
              { label: "الكمية", align: "center" },
              { label: "الإجمالي", align: "left" },
            ],
            rows: [
              [1, "صنف اختبار الطباعة 1", "A-01", 2, "1,200.00"],
              [2, "صنف اختبار الطباعة 2", "B-03", 1, "650.00"],
            ],
            totals: [{ label: "الإجمالي", value: "1,850.00", highlight: true }],
            notes: "اختبار تنسيق الطباعة المباشرة لهذه الشاشة.",
            thermalItems: sampleItems,
            customerName: "عميل نقدي",
            cashierName: "الكاشير",
          },
          currentConfig,
        );

    const mode = await executeDirectPrint({
      config: currentConfig,
      html,
      escPos: {
        shopName: activeBranding.businessName,
        title: currentMeta.label,
        number: "SAMPLE-100",
        customer: "Cash",
        lines: sampleItems.map((i) => ({ name: i.name, qty: i.quantity, total: i.total })),
        totalLabel: "Total",
        totalValue: "1,850.00",
        footer: currentConfig.footerNote || activeBranding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () => toast.error("حظر المتصفح النافذة المنبثقة للطباعة."),
    });
    toast.success(
      mode === "serial"
        ? "تم الإرسال للطابعة الحرارية المتصلة"
        : `تم تنفيذ الطباعة التجريبية لشاشة ${currentMeta.label}`,
    );
  }

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-12">
      <div className="space-y-2 lg:col-span-5">
        <div className="rounded-xl border border-border bg-card p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-1">
            <div>
              <h3 className="text-sm font-bold text-foreground">شاشات المبيعات</h3>
              <p className="text-xs text-muted-foreground">
                اختر أي شاشة لتخصيص الطباعة المباشرة والطباعة التلقائية لها بشكل مستقل.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            {SALES_SCREEN_KEYS.map((key) => {
              const meta = SALES_SCREEN_CATALOG[key];
              const cfg = configs[key];
              const isSelected = key === selectedScreen;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedScreen(key)}
                  className={cn(
                    "w-full rounded-lg border p-2.5 text-start transition-colors",
                    isSelected
                      ? "border-primary bg-primary/8 ring-1 ring-primary/30"
                      : "border-border/80 bg-card hover:bg-muted/40",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{meta.label}</span>
                    <span className="text-[11px] text-muted-foreground font-mono">
                      {labelForDirectPaper(cfg.paperFormat)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium",
                        cfg.directPrintEnabled
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {cfg.directPrintEnabled ? "مباشرة: مفعّلة" : "مباشرة: متوقفة"}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium",
                        cfg.autoPrint
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {cfg.autoPrint ? "تلقائي: مفعّل" : "تلقائي: متوقف"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="lg:col-span-7">
        <div className="rounded-xl border border-border bg-card p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-3">
            <div>
              <h3 className="text-base font-bold text-foreground">{currentMeta.label}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">{currentMeta.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={currentMeta.routePath as never}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-accent whitespace-nowrap"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span>فتح الشاشة</span>
              </Link>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const next = resetScreenPrintConfig(userId, selectedScreen);
                  setConfigs((prev) => ({ ...prev, [selectedScreen]: next }));
                  toast.success(`تمت استعادة الافتراضي لشاشة ${currentMeta.label}`);
                }}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>استعادة الافتراضي</span>
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={currentConfig.directPrintEnabled}
              onClick={() =>
                patchSelected({ directPrintEnabled: !currentConfig.directPrintEnabled })
              }
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border p-3 text-start transition-colors",
                currentConfig.directPrintEnabled
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-border bg-muted/30",
              )}
            >
              <div>
                <div className="text-sm font-semibold text-foreground">تشغيل الطباعة المباشرة</div>
                <div className="text-[11px] text-muted-foreground">
                  {currentConfig.directPrintEnabled
                    ? "مفعّلة (طباعة صامتة أو طابعة USB بدون نافذة)"
                    : "متوقفة (استخدام نافذة الطباعة المعتادة حسب الحاجة)"}
                </div>
              </div>
              {currentConfig.directPrintEnabled ? (
                <Zap className="size-5 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <ZapOff className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              aria-pressed={currentConfig.autoPrint}
              onClick={() => patchSelected({ autoPrint: !currentConfig.autoPrint })}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border p-3 text-start transition-colors",
                currentConfig.autoPrint
                  ? "border-primary/40 bg-primary/10"
                  : "border-border bg-muted/30",
              )}
            >
              <div>
                <div className="text-sm font-semibold text-foreground">
                  الطباعة التلقائية عند الحفظ/الترحيل
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {currentConfig.autoPrint
                    ? "مفعّلة (يُطبع المستند مباشرة بعد إتمام العملية)"
                    : "متوقفة (حفظ/ترحيل دون طباعة تلقائية)"}
                </div>
              </div>
              <Printer
                className={cn(
                  "size-5 shrink-0",
                  currentConfig.autoPrint ? "text-primary" : "text-muted-foreground",
                )}
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>قناة الطباعة لهذه الشاشة</Label>
              <Select
                value={currentConfig.channel}
                onValueChange={(v) => patchSelected({ channel: v as DirectPrintChannel })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="browser_silent">
                    {labelForDirectChannel("browser_silent")}
                  </SelectItem>
                  <SelectItem value="usb_serial">{labelForDirectChannel("usb_serial")}</SelectItem>
                  <SelectItem value="popup">{labelForDirectChannel("popup")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>مقاس الورق الخاص بالشاشة</Label>
              <Select
                value={currentConfig.paperFormat}
                onValueChange={(v) => patchSelected({ paperFormat: v as DirectPrintPaperFormat })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="thermal_80">حراري 80 مم</SelectItem>
                  <SelectItem value="thermal_58">حراري 58 مم</SelectItem>
                  <SelectItem value="a4">A4 قياسي</SelectItem>
                  <SelectItem value="a5">A5 متوسط</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>عدد النسخ</Label>
              <Select
                value={String(currentConfig.copies)}
                onValueChange={(v) => patchSelected({ copies: Number(v) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} {n === 1 ? "نسخة" : "نسخ"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>مقياس حجم الخط</Label>
              <Select
                value={currentConfig.fontScale}
                onValueChange={(v) => patchSelected({ fontScale: v as DirectPrintFontScale })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="compact">مضغوط (Compact)</SelectItem>
                  <SelectItem value="normal">قياسي (Normal)</SelectItem>
                  <SelectItem value="large">كبير واضح (Large)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-border/80 bg-muted/25 p-3">
            <h4 className="text-xs font-semibold text-foreground">عناصر المستند المطبوعة</h4>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={currentConfig.showLogo}
                  onCheckedChange={(v) => patchSelected({ showLogo: Boolean(v) })}
                />
                <span>إظهار الشعار</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={currentConfig.showBarcode}
                  onCheckedChange={(v) => patchSelected({ showBarcode: Boolean(v) })}
                />
                <span>باركود المستند</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={currentConfig.showCashier}
                  onCheckedChange={(v) => patchSelected({ showCashier: Boolean(v) })}
                />
                <span>اسم الكاشير/المستخدم</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={currentConfig.showLocation}
                  onCheckedChange={(v) => patchSelected({ showLocation: Boolean(v) })}
                />
                <span>موقع الرف</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer sm:col-span-2">
                <Checkbox
                  checked={currentConfig.showNotes}
                  onCheckedChange={(v) => patchSelected({ showNotes: Boolean(v) })}
                />
                <span>الملاحظات أسفل المستند</span>
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>ترويسة مخصصة للشاشة</Label>
              <Input
                value={currentConfig.headerNote}
                onChange={(e) => patchSelected({ headerNote: e.target.value })}
                placeholder="مثال: فاتورة ضريبية مبسطة"
              />
            </div>
            <div className="space-y-1.5">
              <Label>تذييل مخصص للشاشة</Label>
              <Input
                value={currentConfig.footerNote}
                onChange={(e) => patchSelected({ footerNote: e.target.value })}
                placeholder="مثال: شكراً لزيارتكم"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Usb className="size-4 text-primary shrink-0" aria-hidden="true" />
              <span>
                {!isWebSerialSupported()
                  ? "ربط USB Serial يتطلب متصفح Chrome/Edge سطح المكتب — الطباعة الصامتة تعمل في كل المتصفحات."
                  : serialConnected
                    ? "طابعة حرارية USB / Serial متصلة وجاهزة للطباعة الفورية."
                    : "اربط طابعة حرارية عبر USB / Serial للطباعة الفورية بدون أي نافذة."}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isWebSerialSupported() &&
                (serialConnected ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={serialBusy}
                    onClick={() => void handleDisconnectSerial()}
                  >
                    فصل USB
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={serialBusy}
                    onClick={() => void handleConnectSerial()}
                  >
                    ربط طابعة USB
                  </Button>
                ))}
              <Button type="button" size="sm" onClick={() => void handleTestScreenPrint()}>
                <Printer className="size-4" aria-hidden="true" />
                <span>طباعة تجريبية لهذه الشاشة</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
