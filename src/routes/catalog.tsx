import { useAuth } from "@/lib/use-auth";
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Printer,
  Package,
  Share2,
  Copy,
  Check,
  MessageSquare,
  LayoutGrid,
  List,
  Table as TableIcon,
  Type,
  Search,
  Sparkles,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory } from "@/hooks/use-inventory";
import { PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  useCatalogSettings,
  saveCatalogSettings,
  type CatalogLayoutMode,
  type CatalogFontSize,
  type CatalogImageShape,
} from "@/lib/catalog-settings";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/catalog")({
  head: () => ({
    meta: [
      { title: "كتالوج المنتجات PDF | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تصدير كتالوج منسق للزبائن بصور الأصناف وأسمائها وأسعارها وقوالب متعددة.",
      },
      { property: "og:title", content: "كتالوج المنتجات PDF | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "كتالوج منتجات احترافي بقوالب أفقية وعمودية وجداول أسعار جاهز للطباعة والمشاركة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CatalogPage,
});

const ALL = "__all";

function CatalogPage() {
  const { canAction, canField, session } = useAuth();
  const { products, categories, settings, qty, categoryName } = useInventory();
  const { settings: catalogSettings } = useCatalogSettings(session?.user.id);

  // Filter and display options
  const [q, setQ] = useState("");
  const [cat, setCat] = useState(ALL);
  const [tier, setTier] = useState<PriceKey>(catalogSettings.defaultTier);
  const [inStock, setInStock] = useState(catalogSettings.inStockOnly);
  const [cols, setCols] = useState(catalogSettings.defaultColumns);
  const [showImages, setShowImages] = useState(catalogSettings.showImages);
  const [layoutMode, setLayoutMode] = useState<CatalogLayoutMode>(catalogSettings.layoutMode);
  const [fontSize, setFontSize] = useState<CatalogFontSize>(catalogSettings.fontSize);
  const [imageShape, setImageShape] = useState<CatalogImageShape>(catalogSettings.imageShape);
  const [copied, setCopied] = useState(false);

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = cat === ALL || p.category_id === cat;
      const matchStock = !inStock || qty(p.id) > 0;
      const matchQuery =
        !query ||
        p.name.toLowerCase().includes(query) ||
        (p.code && p.code.toLowerCase().includes(query)) ||
        (p.barcode && p.barcode.toLowerCase().includes(query));
      return matchCat && matchStock && matchQuery;
    });
  }, [products, cat, inStock, qty, q]);

  function handleSaveAsDefault() {
    saveCatalogSettings(session?.user.id, {
      defaultColumns: cols,
      showImages,
      defaultTier: tier,
      inStockOnly: inStock,
      layoutMode,
      fontSize,
      imageShape,
    });
    toast.success("تم حفظ هذه الخيارات كافتراضية لحسابك بنجاح");
  }

  function handleCopyText() {
    if (list.length === 0) {
      toast.error("لا توجد أصناف لنسخها");
      return;
    }
    const lines = [
      `📋 قائمة أسعار: ${settings?.shop_name || "المتجر"}`,
      cat !== ALL ? `الفئة: ${categoryName(cat)}` : null,
      `التاريخ: ${new Date().toLocaleDateString("ar-YE")}`,
      "-------------------------",
      ...list.map(
        (p, idx) =>
          `${idx + 1}. ${p.name}${p.unit ? ` (${p.unit})` : ""}: ${formatMoney(Number(p[tier] || 0))} ر.ي`,
      ),
      "-------------------------",
      settings?.phone ? `للتواصل والطلب: ${settings.phone}` : null,
    ].filter(Boolean);

    navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    toast.success("تم نسخ قائمة الأصناف والأسعار إلى الحافظة");
    setTimeout(() => setCopied(false), 2000);
  }

  function handleShareWhatsApp() {
    if (list.length === 0) {
      toast.error("لا توجد أصناف لمشاركتها");
      return;
    }
    const header = `*كتالوج وعروض أسعار: ${settings?.shop_name || "المتجر"}*\n`;
    const subheader = cat !== ALL ? `_فئة: ${categoryName(cat)}_\n\n` : "\n";
    const body = list
      .slice(0, 30)
      .map(
        (p, i) =>
          `🔹 *${p.name}* ${p.unit ? `(${p.unit})` : ""}\n   السعر: ${formatMoney(Number(p[tier] || 0))} ر.ي`,
      )
      .join("\n\n");
    const footer =
      list.length > 30 ? `\n\n... وعدد ${list.length - 30} أصناف أخرى متوفرة لدينا.` : "";
    const contact = settings?.phone ? `\n\n📞 للطلب والاستفسار: ${settings.phone}` : "";

    const fullMsg = encodeURIComponent(`${header}${subheader}${body}${footer}${contact}`);
    window.open(`https://wa.me/?text=${fullMsg}`, "_blank");
  }

  function print() {
    if (!canAction("catalog.print")) return;
    const style = document.createElement("style");
    style.textContent = `
      @page {
        size: A4;
        margin: 8mm;
      }
      @media print {
        body {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        .no-print {
          display: none !important;
        }
        .print-area {
          padding: 0 !important;
          background: white !important;
          color: black !important;
        }
      }
    `;
    document.head.appendChild(style);
    window.print();
    setTimeout(() => style.remove(), 600);
  }

  // Typography scale classes based on font size selection
  const fontClasses = {
    sm: {
      name: "text-xs font-semibold",
      price: "text-xs font-bold text-primary",
      desc: "text-[10px] text-muted-foreground",
      badge: "text-[9px] px-1 py-0",
      table: "text-xs py-1.5 px-2",
      cardPad: "p-2",
    },
    md: {
      name: "text-sm font-bold",
      price: "text-base font-bold text-primary",
      desc: "text-xs text-muted-foreground",
      badge: "text-[10px] px-1.5 py-0.5",
      table: "text-sm py-2 px-3",
      cardPad: "p-3",
    },
    lg: {
      name: "text-base font-extrabold",
      price: "text-lg font-black text-primary",
      desc: "text-xs text-muted-foreground",
      badge: "text-xs px-2 py-0.5",
      table: "text-base py-2.5 px-3",
      cardPad: "p-4",
    },
  }[fontSize];

  // Image template classes based on image shape selection
  const imageShapeClass = {
    rounded: "rounded-lg object-contain bg-muted/40 p-1 border border-border/50",
    circle: "rounded-full object-cover border-2 border-primary/20 shadow-xs",
    card: "rounded-xl object-contain bg-white shadow-sm border border-border/80 p-2",
  }[imageShape];

  return (
    <AppShell title="كتالوج المنتجات">
      {/* Configuration Toolbar */}
      <div className="no-print space-y-3 mb-5 rounded-xl bg-card shadow-card p-4 border border-border">
        {/* Top filter row */}
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="space-y-1 flex-1 min-w-44">
            <Label className="text-xs">بحث في الأصناف</Label>
            <div className="relative">
              <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="ابحث بالاسم أو الكود..."
                className="pr-8 h-8 text-xs bg-background"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">الفئة</Label>
            <Select value={cat} onValueChange={setCat}>
              <SelectTrigger className="w-36 h-8 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>كل الفئات</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">شريحة السعر</Label>
            <Select value={tier} onValueChange={(v) => setTier(v as PriceKey)}>
              <SelectTrigger className="w-32 h-8 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRICE_TIERS.filter((t) => canField(t.key)).map((t) => (
                  <SelectItem key={t.key} value={t.key}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">طريقة العرض</Label>
            <Select value={layoutMode} onValueChange={(v) => setLayoutMode(v as CatalogLayoutMode)}>
              <SelectTrigger className="w-40 h-8 text-xs bg-background font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="grid_vertical">
                  <span className="flex items-center gap-1.5">
                    <LayoutGrid className="size-3.5 text-primary" /> بطاقات عمودية (شبكة)
                  </span>
                </SelectItem>
                <SelectItem value="grid_horizontal">
                  <span className="flex items-center gap-1.5">
                    <List className="size-3.5 text-primary" /> بطاقات أفقية (قائمة)
                  </span>
                </SelectItem>
                <SelectItem value="table_vertical">
                  <span className="flex items-center gap-1.5">
                    <TableIcon className="size-3.5 text-primary" /> جدول أسعار عمودي فقط
                  </span>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">حجم الخط</Label>
            <Select value={fontSize} onValueChange={(v) => setFontSize(v as CatalogFontSize)}>
              <SelectTrigger className="w-28 h-8 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sm">صغير</SelectItem>
                <SelectItem value="md">متوسط</SelectItem>
                <SelectItem value="lg">كبير</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {layoutMode === "grid_vertical" && (
            <div className="space-y-1">
              <Label className="text-xs">الأعمدة</Label>
              <Select value={cols} onValueChange={(v) => setCols(v as "2" | "3" | "4" | "5")}>
                <SelectTrigger className="w-20 h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["2", "3", "4", "5"].map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {layoutMode !== "table_vertical" && showImages && (
            <div className="space-y-1">
              <Label className="text-xs">قالب الصورة</Label>
              <Select
                value={imageShape}
                onValueChange={(v) => setImageShape(v as CatalogImageShape)}
              >
                <SelectTrigger className="w-28 h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="rounded">مربع ناعم</SelectItem>
                  <SelectItem value="circle">دائري</SelectItem>
                  <SelectItem value="card">مؤطر أنيق</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Bottom controls and action row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-border/70 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            {layoutMode !== "table_vertical" && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <Switch checked={showImages} onCheckedChange={setShowImages} />
                <span>عرض الصور</span>
              </label>
            )}
            <label className="flex items-center gap-1.5 cursor-pointer">
              <Switch checked={inStock} onCheckedChange={setInStock} />
              <span>المتوفر بالمستودع فقط</span>
            </label>
            <span className="text-muted-foreground">
              عدد الأصناف: <strong className="text-foreground">{list.length}</strong> صنف
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSaveAsDefault}
              className="h-8 text-xs gap-1"
              title="حفظ هذا النمط كعرض افتراضي عند فتح الكتالوج"
            >
              <Save className="size-3.5" />
              حفظ كافتراضي
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyText}
              className="h-8 text-xs gap-1"
            >
              {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
              نسخ نص الأسعار
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleShareWhatsApp}
              className="h-8 text-xs gap-1 text-success border-success/30 hover:bg-success-soft"
            >
              <MessageSquare className="size-3.5" />
              مشاركة واتساب
            </Button>
            <Button
              type="button"
              disabled={!canAction("catalog.print") || list.length === 0}
              onClick={print}
              className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground shadow"
            >
              <Printer className="size-3.5" />
              تصدير PDF / طباعة
            </Button>
          </div>
        </div>
      </div>

      {/* Printable Catalog Content Area */}
      <div className="print-area bg-card rounded-xl p-5 print:p-0 text-foreground shadow-card border border-border">
        {/* Header banner */}
        <div className="text-center mb-5 border-b pb-4">
          <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {settings?.shop_name || "مؤسسة الأعمال الذكية"}
          </div>
          <div className="text-xs sm:text-sm text-muted-foreground mt-1 flex flex-wrap items-center justify-center gap-2">
            <span>كتالوج وعروض الأسعار{cat !== ALL ? ` — فئة: ${categoryName(cat)}` : ""}</span>
            {settings?.phone && <span>· هاتف: {settings.phone}</span>}
            <span>· التاريخ: {new Date().toLocaleDateString("ar-YE")}</span>
            <Badge variant="outline" className="text-[10px] py-0">
              {PRICE_TIERS.find((t) => t.key === tier)?.label || "سعر البيع"}
            </Badge>
          </div>
        </div>

        {/* 1. Mode: Grid Vertical (بطاقات عمودية مع صور) */}
        {layoutMode === "grid_vertical" && (
          <div
            className="grid gap-3.5"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {list.map((p) => (
              <div
                key={p.id}
                className={`rounded-xl border border-border bg-card ${fontClasses.cardPad} flex flex-col items-center text-center break-inside-avoid shadow-xs hover:border-primary/40 transition-colors`}
              >
                {showImages && (
                  <div className="w-full aspect-square max-w-[180px] grid place-items-center mb-2 overflow-hidden">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className={`size-full ${imageShapeClass}`}
                      />
                    ) : (
                      <div className={`size-full grid place-items-center ${imageShapeClass}`}>
                        <Package className="size-8 text-muted-foreground/60" />
                      </div>
                    )}
                  </div>
                )}
                <div className={`${fontClasses.name} leading-snug line-clamp-2`}>{p.name}</div>
                {(p.code || p.unit) && (
                  <div className="mt-1 flex items-center gap-1.5 text-muted-foreground">
                    {p.code && (
                      <span
                        className="font-mono text-[10px] bg-muted px-1.5 py-0.2 rounded"
                        dir="ltr"
                      >
                        {p.code}
                      </span>
                    )}
                    {p.unit && <span className={fontClasses.badge}>{p.unit}</span>}
                  </div>
                )}
                {p.description && (
                  <div className={`mt-1 line-clamp-2 ${fontClasses.desc}`}>{p.description}</div>
                )}
                {canField(tier) && (
                  <div className={`mt-2 ${fontClasses.price}`}>
                    {formatMoney(Number(p[tier] || 0))}{" "}
                    <span className="text-xs font-normal">ر.ي</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 2. Mode: Grid Horizontal (بطاقات أفقية: صورة بالجانب والبيانات بجانبها) */}
        {layoutMode === "grid_horizontal" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {list.map((p) => (
              <div
                key={p.id}
                className={`rounded-xl border border-border bg-card ${fontClasses.cardPad} flex items-center gap-3.5 break-inside-avoid shadow-xs hover:border-primary/40 transition-colors`}
              >
                {showImages && (
                  <div className="size-20 shrink-0 grid place-items-center overflow-hidden">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className={`size-full ${imageShapeClass}`}
                      />
                    ) : (
                      <div className={`size-full grid place-items-center ${imageShapeClass}`}>
                        <Package className="size-7 text-muted-foreground/60" />
                      </div>
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className={`${fontClasses.name} truncate`}>{p.name}</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                    {p.code && (
                      <span
                        className="font-mono text-[10px] bg-muted px-1.5 py-0.2 rounded"
                        dir="ltr"
                      >
                        {p.code}
                      </span>
                    )}
                    {p.unit && (
                      <Badge variant="secondary" className={fontClasses.badge}>
                        {p.unit}
                      </Badge>
                    )}
                    {p.category_id && (
                      <span className="text-[10px] text-muted-foreground">
                        {categoryName(p.category_id)}
                      </span>
                    )}
                  </div>
                  {p.description && (
                    <div className={`line-clamp-1 ${fontClasses.desc}`}>{p.description}</div>
                  )}
                  {canField(tier) && (
                    <div className={fontClasses.price}>
                      {formatMoney(Number(p[tier] || 0))}{" "}
                      <span className="text-xs font-normal">ر.ي</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 3. Mode: Table Vertical (جدول عمودي باسم وسعر الصنف فقط) */}
        {layoutMode === "table_vertical" && (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-xs font-bold text-muted-foreground">
                  <th className="py-2.5 px-3 w-12 text-center">#</th>
                  <th className="py-2.5 px-3 text-start">اسم الصنف</th>
                  <th className="py-2.5 px-3 text-start">الكود / الباركود</th>
                  <th className="py-2.5 px-3 text-start">الفئة</th>
                  <th className="py-2.5 px-3 text-start">الوحدة</th>
                  <th className="py-2.5 px-3 text-end font-bold">السعر (ر.ي)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.map((p, idx) => (
                  <tr
                    key={p.id}
                    className={`hover:bg-muted/30 break-inside-avoid ${idx % 2 === 0 ? "bg-card" : "bg-muted/10"}`}
                  >
                    <td
                      className={`${fontClasses.table} text-center font-mono text-muted-foreground`}
                    >
                      {idx + 1}
                    </td>
                    <td className={`${fontClasses.table} font-bold text-foreground`}>
                      <div>{p.name}</div>
                      {p.description && (
                        <div className="text-[10px] text-muted-foreground font-normal line-clamp-1">
                          {p.description}
                        </div>
                      )}
                    </td>
                    <td
                      className={`${fontClasses.table} font-mono text-muted-foreground`}
                      dir="ltr"
                    >
                      {p.barcode || p.code || "—"}
                    </td>
                    <td className={`${fontClasses.table} text-muted-foreground`}>
                      {categoryName(p.category_id) || "—"}
                    </td>
                    <td className={`${fontClasses.table} text-muted-foreground`}>
                      {p.unit || "حبة"}
                    </td>
                    <td className={`${fontClasses.table} text-end font-extrabold text-primary`}>
                      {formatMoney(Number(p[tier] || 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {list.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            <Package className="size-12 mx-auto mb-2 opacity-40" />
            <p className="font-medium">لا توجد أصناف مطابقة لعوامل التصفية الحالية</p>
          </div>
        )}

        {/* Footer notes */}
        <div className="mt-6 pt-3 border-t border-dashed border-border/80 text-center text-xs text-muted-foreground flex flex-wrap justify-between items-center gap-2">
          <span>
            {catalogSettings.defaultTerms || "الأسعار بالريال اليمني، والتسليم من المستودع."}
          </span>
          <span>{settings?.shop_name || "نظام المخزون الذكي"}</span>
        </div>
      </div>
    </AppShell>
  );
}
