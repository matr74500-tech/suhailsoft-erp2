import { useAuth } from "@/lib/use-auth";
import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Printer, Package, MessageSquare, Copy, FileText, Check } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory } from "@/hooks/use-inventory";
import { PRICE_TIERS, type PriceKey } from "@/lib/inventory-utils";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCatalogSettings } from "@/lib/catalog-settings";
import { buildWhatsAppUrl } from "@/lib/share";

export const Route = createFileRoute("/catalog")({
  head: () => ({
    meta: [
      { title: "كتالوج المنتجات الاحترافي | نظام المخزون الذكي" },
      {
        name: "description",
        content: "تصدير كتالوج منسق للزبائن بصور الأصناف وأسمائها وأسعارها حسب الشرائح.",
      },
      { property: "og:title", content: "كتالوج المنتجات الاحترافي | نظام المخزون الذكي" },
      { property: "og:description", content: "كتالوج منتجات جاهز للمشاركة بصيغة PDF وعبر واتساب." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CatalogPage,
});

const ALL = "__all";

function CatalogPage() {
  const { canAction, canField, session } = useAuth();
  const navigate = useNavigate();
  const { products, categories, settings, qty, categoryName } = useInventory();
  const { settings: catalogPrefs } = useCatalogSettings(session?.user.id);

  const [cat, setCat] = useState(ALL);
  const [tier, setTier] = useState<PriceKey>(catalogPrefs.defaultTier);
  const [inStock, setInStock] = useState(catalogPrefs.inStockOnly);
  const [showImages, setShowImages] = useState(catalogPrefs.showImages);
  const [cols, setCols] = useState(catalogPrefs.defaultColumns);

  const list = useMemo(
    () =>
      products.filter((p) => (cat === ALL || p.category_id === cat) && (!inStock || qty(p.id) > 0)),
    [products, cat, inStock, qty],
  );

  function printCatalog() {
    if (!canAction("catalog.print")) return;
    const style = document.createElement("style");
    style.textContent = "@page { size: A4; margin: 10mm; }";
    document.head.appendChild(style);
    window.print();
    setTimeout(() => style.remove(), 500);
  }

  function shareWhatsApp() {
    const header = `📋 كتالوج منتجات ${settings?.shop_name || "المتجر"}${cat !== ALL ? ` (${categoryName(cat)})` : ""}:`;
    const lines = list
      .slice(0, 15)
      .map((p) => `▪️ ${p.name} — ${formatMoney(Number(p[tier] || 0))} ر.ي`)
      .join("\n");
    const footer =
      list.length > 15
        ? `\n... و${list.length - 15} صنفاً آخر.\nتواصل معنا للطلب!`
        : "\nيسعدنا تواصلكم وزيارتكم!";
    const text = `${header}\n\n${lines}\n${footer}`;
    const url = buildWhatsAppUrl("", text);
    window.open(url, "_blank");
    toast.success("تم تجهيز رسالة الكتالوج لواتساب");
  }

  function copyTextSummary() {
    const summary = list.map((p) => `${p.name}\t${formatMoney(Number(p[tier] || 0))}`).join("\n");
    navigator.clipboard.writeText(summary);
    toast.success("تم نسخ قائمة الأصناف والأسعار للحافظة");
  }

  return (
    <AppShell title="كتالوج المنتجات الاحترافي">
      <div className="no-print flex flex-wrap items-end gap-3 mb-5 rounded-xl bg-card shadow-card p-4">
        <div className="space-y-1">
          <Label className="text-xs">الفئة</Label>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger className="w-40 text-xs">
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
            <SelectTrigger className="w-36 text-xs">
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
          <Label className="text-xs">الأعمدة</Label>
          <Select value={cols} onValueChange={setCols}>
            <SelectTrigger className="w-20 text-xs">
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
        <div className="flex items-center gap-2 h-9 px-2 rounded border bg-background text-xs">
          <Switch checked={showImages} onCheckedChange={setShowImages} /> عرض الصور
        </div>
        <div className="flex items-center gap-2 h-9 px-2 rounded border bg-background text-xs">
          <Switch checked={inStock} onCheckedChange={setInStock} /> المتوفر فقط
        </div>
        <div className="flex-1" />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={copyTextSummary}>
            <Copy className="size-3.5 me-1" /> نسخ القائمة
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={shareWhatsApp}
            className="text-success border-success/40 bg-success-soft"
          >
            <MessageSquare className="size-3.5 me-1" /> واتساب
          </Button>
          <Button size="sm" disabled={!canAction("catalog.print")} onClick={printCatalog}>
            <Printer className="size-3.5 me-1" /> طباعة / PDF
          </Button>
        </div>
      </div>

      <div className="print-area bg-card rounded-xl p-6 print:p-0 text-foreground shadow-card">
        <div className="text-center mb-6 border-b pb-4">
          <div className="text-3xl font-bold">{settings?.shop_name || "نظام المخزون الذكي"}</div>
          <div className="text-sm text-muted-foreground">
            كتالوج المنتجات الرسمي{cat !== ALL ? ` — ${categoryName(cat)}` : ""}
            {settings?.phone ? ` · هاتف: ${settings.phone}` : ""}
          </div>
        </div>

        {list.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground text-sm">
            لا توجد أصناف مطابقة للخيارات المحددة
          </div>
        ) : (
          <div
            className="grid gap-4"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {list.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border p-3 flex flex-col items-center text-center break-inside-avoid bg-card shadow-2xs"
              >
                {showImages && (
                  <div className="aspect-square w-full rounded-md bg-muted overflow-hidden grid place-items-center mb-2">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="size-full object-cover"
                      />
                    ) : (
                      <Package className="size-10 text-muted-foreground" />
                    )}
                  </div>
                )}
                <div className="font-semibold text-sm leading-snug">{p.name}</div>
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  {p.code ? `كود: ${p.code}` : ""} · الوحدة: {p.unit}
                </div>
                {p.description && (
                  <div className="text-xs text-muted-foreground line-clamp-2 mt-1">
                    {p.description}
                  </div>
                )}
                {canField(tier) && (
                  <div className="mt-2 text-base font-bold text-primary tabular-nums">
                    {formatMoney(Number(p[tier] || 0))} ر.ي
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
