import { useState } from "react";
import { SlidersHorizontal, MessageSquare, Image, RotateCcw, Check, Barcode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useCatalogSettings,
  type CatalogLayoutMode,
  type CatalogFontSize,
  type CatalogImageShape,
} from "@/lib/catalog-settings";
import { PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";

export function CatalogSettingsPanel({ userId }: { userId?: string | null | undefined }) {
  const { settings, update, reset } = useCatalogSettings(userId);
  const [termsDraft, setTermsDraft] = useState(settings.defaultTerms);

  return (
    <div className="mt-4 space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">إعدادات الكتالوج وعروض الأسعار</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            تخصيص الخيارات الافتراضية لعرض الكتالوج، طرق المشاركة، وشروط عروض الأسعار المرتبطة بها.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            reset();
            setTermsDraft(
              "الأسعار بالريال اليمني صالحة للفترة المحددة أعلاه، والتسليم من المستودع.",
            );
            toast.info("تمت استعادة الإعدادات الافتراضية");
          }}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          استعادة الافتراضي
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Catalog Defaults */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-card space-y-4">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Image className="size-4 text-primary" />
            إعدادات الكتالوج الافتراضية
          </h3>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">طريقة العرض الافتراضية</Label>
                <Select
                  value={settings.layoutMode}
                  onValueChange={(v) => update({ layoutMode: v as CatalogLayoutMode })}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="grid_vertical">بطاقات عمودية (شبكة)</SelectItem>
                    <SelectItem value="grid_horizontal">بطاقات أفقية (قائمة)</SelectItem>
                    <SelectItem value="table_vertical">جدول عمودي (اسم وسعر فقط)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">حجم الخط الافتراضي</Label>
                <Select
                  value={settings.fontSize}
                  onValueChange={(v) => update({ fontSize: v as CatalogFontSize })}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sm">صغير (مدمج)</SelectItem>
                    <SelectItem value="md">متوسط (قياسي)</SelectItem>
                    <SelectItem value="lg">كبير (بارز)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">شكل وقالب الصورة</Label>
                <Select
                  value={settings.imageShape}
                  onValueChange={(v) => update({ imageShape: v as CatalogImageShape })}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rounded">مربع بحواف ناعمة</SelectItem>
                    <SelectItem value="circle">دائري</SelectItem>
                    <SelectItem value="card">بطاقة مؤطرة مع ظل</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">عدد الأعمدة (للبطاقات العمودية)</Label>
                <Select
                  value={settings.defaultColumns}
                  onValueChange={(v) => update({ defaultColumns: v as "2" | "3" | "4" | "5" })}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">أعمدة (2)</SelectItem>
                    <SelectItem value="3">أعمدة (3 - موصى به)</SelectItem>
                    <SelectItem value="4">أعمدة (4)</SelectItem>
                    <SelectItem value="5">أعمدة (5)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">شريحة السعر الافتراضية للكتالوج والعروض</Label>
              <Select
                value={settings.defaultTier}
                onValueChange={(v) => update({ defaultTier: v as PriceKey })}
              >
                <SelectTrigger className="bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRICE_TIERS.map((t) => (
                    <SelectItem key={t.key} value={t.key}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background p-3">
              <div className="space-y-0.5">
                <Label htmlFor="setting-show-images" className="text-xs font-bold cursor-pointer">
                  عرض صور الأصناف افتراضياً
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  إظهار الصور في الكتالوج والطباعة
                </p>
              </div>
              <Switch
                id="setting-show-images"
                checked={settings.showImages}
                onCheckedChange={(checked) => update({ showImages: checked })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background p-3">
              <div className="space-y-0.5">
                <Label htmlFor="setting-instock-only" className="text-xs font-bold cursor-pointer">
                  تصفية الأصناف المتوفرة فقط افتراضياً
                </Label>
                <p className="text-[11px] text-muted-foreground">إخفاء الأصناف ذات الرصيد الصفري</p>
              </div>
              <Switch
                id="setting-instock-only"
                checked={settings.inStockOnly}
                onCheckedChange={(checked) => update({ inStockOnly: checked })}
              />
            </div>
          </div>
        </div>

        {/* Quotation & Sharing Defaults */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-card space-y-4">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <MessageSquare className="size-4 text-success" />
            شروط وقنوات مشاركة عروض الأسعار
          </h3>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">مدة الصلاحية الافتراضية (أيام)</Label>
              <Input
                type="number"
                min="1"
                max="365"
                value={settings.defaultValidityDays}
                onChange={(e) => update({ defaultValidityDays: Number(e.target.value) || 30 })}
                className="bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">الشروط والأحكام الافتراضية لعروض الأسعار</Label>
              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={termsDraft}
                  onChange={(e) => setTermsDraft(e.target.value)}
                  className="w-full rounded-md border border-input bg-background p-2 text-xs leading-relaxed"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    update({ defaultTerms: termsDraft });
                    toast.success("تم حفظ الشروط الافتراضية لعروض الأسعار");
                  }}
                >
                  <Check className="size-3.5 me-1" /> حفظ الشروط
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Stocktake & Barcode Scanner Settings */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-card space-y-4 md:col-span-2">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Barcode className="size-4 text-primary" />
            إعدادات الجرد ومسح الباركود (اختياري)
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background p-3">
              <div className="space-y-0.5">
                <Label htmlFor="setting-auto-increase" className="text-xs font-bold cursor-pointer">
                  زيادة الكمية تلقائياً عند مسح باركود موجود
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  زيادة رصيد الصنف الجاري بـ +1 أو العد السريع في شاشة الجرد
                </p>
              </div>
              <Switch
                id="setting-auto-increase"
                checked={settings.autoIncreaseScannedQty}
                onCheckedChange={(checked) => update({ autoIncreaseScannedQty: checked })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background p-3">
              <div className="space-y-0.5">
                <Label
                  htmlFor="setting-auto-open-unknown"
                  className="text-xs font-bold cursor-pointer"
                >
                  فتح نافذة صنف جديد تلقائياً عند مسح باركود غير مسجّل
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  إدراج الباركود المجهول وفتح شاشة الإضافة السريعة فوراً
                </p>
              </div>
              <Switch
                id="setting-auto-open-unknown"
                checked={settings.autoOpenNewProductOnUnknownBarcode}
                onCheckedChange={(checked) =>
                  update({ autoOpenNewProductOnUnknownBarcode: checked })
                }
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
