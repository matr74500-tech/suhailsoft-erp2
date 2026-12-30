import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Check,
  Printer,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Usb,
  Zap,
  ZapOff,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  disconnectDirectThermalPrinter,
  executeDirectPrint,
  hasConnectedSerialPrinter,
  isWebSerialSupported,
  labelForDirectPaper,
  type DirectPrintChannel,
  type DirectPrintFontScale,
  type DirectPrintPaperFormat,
  type SalesScreenKey,
  useScreenDirectPrint,
} from "@/lib/direct-print";
import type { DocumentBranding } from "@/lib/document-branding";
import { cn } from "@/lib/utils";

type DirectPrintBarProps = {
  screen: SalesScreenKey;
  userId?: string | null | undefined;
  branding?: DocumentBranding | undefined;
  className?: string | undefined;
};

const FALLBACK_TEST_BRANDING: DocumentBranding = {
  businessName: "متجري",
  businessActivity: "نقطة بيع ومبيعات",
  address: null,
  phone: null,
  logoUrl: null,
  marketingSlogan: "شكراً لتعاملكم معنا",
};

export function DirectPrintBar({ screen, userId, branding, className }: DirectPrintBarProps) {
  const { config, meta, updateConfig, toggleAutoPrint, toggleDirectPrint, resetConfig } =
    useScreenDirectPrint(screen, userId);
  const [serialConnected, setSerialConnected] = useState(() => hasConnectedSerialPrinter());
  const [serialBusy, setSerialBusy] = useState(false);

  async function handleConnectSerial() {
    setSerialBusy(true);
    try {
      await connectDirectThermalPrinter();
      setSerialConnected(hasConnectedSerialPrinter());
      updateConfig({ channel: "usb_serial", directPrintEnabled: true });
      toast.success("تم ربط الطابعة الحرارية عبر USB / Serial");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر ربط الطابعة المباشرة");
    } finally {
      setSerialBusy(false);
    }
  }

  async function handleDisconnectSerial() {
    setSerialBusy(true);
    try {
      await disconnectDirectThermalPrinter();
      setSerialConnected(false);
      toast.success("تم فصل الطابعة المباشرة");
    } finally {
      setSerialBusy(false);
    }
  }

  async function handleTestPrint() {
    const activeBranding = branding ?? FALLBACK_TEST_BRANDING;
    const isThermal = config.paperFormat === "thermal_80" || config.paperFormat === "thermal_58";
    const sampleItems = [
      { name: "صنف تجريبي أول", quantity: 2, total: 1500, location: "A-12" },
      { name: "صنف تجريبي ثانٍ", quantity: 1, total: 850, location: "B-04" },
    ];
    const html = isThermal
      ? buildStyledThermalReceiptHtml(
          {
            title: `اختبار طباعة — ${meta.label}`,
            number: "TEST-001",
            customer: "عميل نقدي",
            branding: activeBranding,
            items: sampleItems,
            totals: [{ label: "الإجمالي التجريبي", value: "2,350.00", bold: true }],
            notes: "ورقة اختبار للتأكد من جاهزية الطابعة وإعدادات الشاشة.",
          },
          config,
          "المستخدم الحالي",
        )
      : buildStyledSalesDocumentHtml(
          {
            title: `اختبار طباعة — ${meta.label}`,
            number: "TEST-001",
            branding: activeBranding,
            metaItems: [
              { label: "الشاشة", value: meta.label },
              { label: "العميل", value: "عميل نقدي" },
              { label: "الورق", value: labelForDirectPaper(config.paperFormat) },
            ],
            columns: [
              { label: "#", align: "center" },
              { label: "الصنف", align: "right" },
              { label: "الموقع", align: "center" },
              { label: "الكمية", align: "center" },
              { label: "الإجمالي", align: "left" },
            ],
            rows: [
              [1, "صنف تجريبي أول", "A-12", 2, "1,500.00"],
              [2, "صنف تجريبي ثانٍ", "B-04", 1, "850.00"],
            ],
            totals: [{ label: "الإجمالي التجريبي", value: "2,350.00", highlight: true }],
            notes: "ورقة اختبار للتأكد من جاهزية الطابعة وإعدادات الشاشة.",
            thermalItems: sampleItems,
            customerName: "عميل نقدي",
            cashierName: "المستخدم الحالي",
          },
          config,
        );

    const mode = await executeDirectPrint({
      config,
      html,
      escPos: {
        shopName: activeBranding.businessName,
        title: meta.label,
        number: "TEST-001",
        customer: "Cash Customer",
        lines: sampleItems.map((i) => ({ name: i.name, qty: i.quantity, total: i.total })),
        totalLabel: "Total",
        totalValue: "2,350.00",
        footer: config.footerNote || activeBranding.marketingSlogan || "Thank you",
      },
      onPopupBlocked: () =>
        toast.error("المتصفح حظر نافذة الطباعة. فعّل الطباعة المباشرة الصامتة أو اسمح بالنوافذ."),
    });
    if (mode === "serial") {
      toast.success("تم إرسال أمر الطباعة إلى الطابعة الحرارية المتصلة");
    } else if (mode === "silent") {
      toast.success(`تم تشغيل الطباعة المباشرة لشاشة ${meta.label}`);
    }
  }

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1.5 rounded-lg border border-border/80 bg-card/85 px-2.5 py-1.5 text-xs",
        className,
      )}
      data-screen-print-bar={screen}
    >
      <Button
        type="button"
        size="sm"
        variant={config.autoPrint ? "default" : "outline"}
        aria-pressed={config.autoPrint}
        onClick={() => {
          const next = toggleAutoPrint();
          toast.success(
            next.autoPrint
              ? `تم تفعيل الطباعة التلقائية في ${meta.label}`
              : `تم إيقاف الطباعة التلقائية في ${meta.label}`,
          );
        }}
        className={cn(
          "h-8 gap-1.5 whitespace-nowrap px-2.5 text-xs font-medium",
          config.autoPrint && "bg-primary text-primary-foreground",
        )}
        title="تحديد ما إذا كانت هذه الشاشة تطبع تلقائياً بعد حفظ أو ترحيل العملية"
      >
        <Printer className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{config.autoPrint ? "طباعة تلقائية: مفعّلة" : "طباعة تلقائية: متوقفة"}</span>
      </Button>

      <Button
        type="button"
        size="sm"
        variant={config.directPrintEnabled ? "secondary" : "outline"}
        aria-pressed={config.directPrintEnabled}
        onClick={() => {
          const next = toggleDirectPrint();
          toast.success(
            next.directPrintEnabled
              ? `تم تشغيل الطباعة المباشرة لشاشة ${meta.label}`
              : `تم إيقاف الطباعة المباشرة والعودة للنافذة القياسية في ${meta.label}`,
          );
        }}
        className={cn(
          "h-8 gap-1.5 whitespace-nowrap px-2.5 text-xs font-medium",
          config.directPrintEnabled
            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            : "text-muted-foreground",
        )}
        title="تشغيل أو إيقاف الطباعة المباشرة حسب الاحتياج لهذه الشاشة فقط"
      >
        {config.directPrintEnabled ? (
          <Zap className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ZapOff className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {config.directPrintEnabled
            ? `طباعة مباشرة: مفعّلة (${labelForDirectPaper(config.paperFormat)})`
            : "طباعة مباشرة: متوقفة"}
        </span>
      </Button>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 whitespace-nowrap px-2.5 text-xs"
            aria-label={`تخصيص الطباعة لشاشة ${meta.label}`}
          >
            <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
            <span>تخصيص الطباعة</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 sm:w-96 p-4 space-y-3" dir="rtl">
          <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-2">
            <div>
              <p className="text-sm font-bold text-foreground">تخصيص: {meta.label}</p>
              <p className="text-[11px] text-muted-foreground">
                تُحفظ هذه الإعدادات لهذه الشاشة فقط دون التأثير على بقية الشاشات.
              </p>
            </div>
            <Link
              to="/sales_settings"
              search={{ tab: "direct_print" } as never}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground whitespace-nowrap"
            >
              <Settings2 className="size-3" aria-hidden="true" />
              <span>الإعدادات الكاملة</span>
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label className="text-xs">قناة الطباعة</Label>
              <Select
                value={config.channel}
                onValueChange={(v) => updateConfig({ channel: v as DirectPrintChannel })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="browser_silent">مباشرة صامتة (Iframe)</SelectItem>
                  <SelectItem value="usb_serial">طابعة حرارية USB / Serial</SelectItem>
                  <SelectItem value="popup">نافذة معاينة متصفح</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">مقاس الورق</Label>
              <Select
                value={config.paperFormat}
                onValueChange={(v) => updateConfig({ paperFormat: v as DirectPrintPaperFormat })}
              >
                <SelectTrigger className="h-8 text-xs">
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

            <div className="space-y-1">
              <Label className="text-xs">عدد النسخ</Label>
              <Select
                value={String(config.copies)}
                onValueChange={(v) => updateConfig({ copies: Number(v) })}
              >
                <SelectTrigger className="h-8 text-xs">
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

            <div className="space-y-1">
              <Label className="text-xs">حجم خط الطباعة</Label>
              <Select
                value={config.fontScale}
                onValueChange={(v) => updateConfig({ fontScale: v as DirectPrintFontScale })}
              >
                <SelectTrigger className="h-8 text-xs">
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

          <div className="grid grid-cols-2 gap-2 rounded-md border border-border/70 bg-muted/30 p-2.5">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox
                checked={config.showLogo}
                onCheckedChange={(v) => updateConfig({ showLogo: Boolean(v) })}
              />
              <span>إظهار الشعار</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox
                checked={config.showBarcode}
                onCheckedChange={(v) => updateConfig({ showBarcode: Boolean(v) })}
              />
              <span>باركود المستند</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox
                checked={config.showCashier}
                onCheckedChange={(v) => updateConfig({ showCashier: Boolean(v) })}
              />
              <span>اسم الكاشير</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox
                checked={config.showLocation}
                onCheckedChange={(v) => updateConfig({ showLocation: Boolean(v) })}
              />
              <span>موقع الرف</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer col-span-2">
              <Checkbox
                checked={config.showNotes}
                onCheckedChange={(v) => updateConfig({ showNotes: Boolean(v) })}
              />
              <span>طباعة الملاحظات أسفل المستند</span>
            </label>
          </div>

          <div className="grid gap-2">
            <div className="space-y-1">
              <Label className="text-xs">ترويسة مخصصة لهذه الشاشة</Label>
              <Input
                value={config.headerNote}
                onChange={(e) => updateConfig({ headerNote: e.target.value })}
                placeholder="مثال: نسخة العميل السريعة"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">تذييل مخصص لهذه الشاشة</Label>
              <Input
                value={config.footerNote}
                onChange={(e) => updateConfig({ footerNote: e.target.value })}
                placeholder="مثال: البضاعة المباعة لا ترد إلا بفاتورة"
                className="h-8 text-xs"
              />
            </div>
          </div>

          {config.channel === "usb_serial" && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-2 text-xs">
              <div className="flex items-center gap-1.5">
                <Usb className="size-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>
                  {!isWebSerialSupported()
                    ? "USB Serial غير مدعوم هنا — سيُستخدم الصامت"
                    : serialConnected
                      ? "الطابعة الحرارية متصلة"
                      : "الطابعة الحرارية غير مربوطة"}
                </span>
              </div>
              {isWebSerialSupported() &&
                (serialConnected ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-[11px]"
                    disabled={serialBusy}
                    onClick={() => void handleDisconnectSerial()}
                  >
                    فصل
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2 text-[11px]"
                    disabled={serialBusy}
                    onClick={() => void handleConnectSerial()}
                  >
                    ربط طابعة
                  </Button>
                ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                resetConfig();
                toast.success(`تمت استعادة الإعدادات الافتراضية لشاشة ${meta.label}`);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>استعادة الافتراضي</span>
            </Button>

            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => void handleTestPrint()}
            >
              <Check className="size-3.5" aria-hidden="true" />
              <span>طباعة تجريبية</span>
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
