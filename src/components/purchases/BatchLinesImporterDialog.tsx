import { useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { findByCode, num, readSheet, str } from "@/lib/inventory-utils";
import type { Product } from "@/hooks/use-inventory";
import { formatMoney } from "@/lib/money";
import {
  Upload,
  FileSpreadsheet,
  ClipboardPaste,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Package,
} from "lucide-react";
import { toast } from "sonner";

export interface ParsedImportLine {
  rawInput: string;
  product: Product | null;
  productName: string;
  qty: number;
  cost: number;
  price: string;
  wholesale: string;
}

interface BatchLinesImporterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
  canEditCost: boolean;
  canEditPrice: boolean;
  onImportLines: (
    items: Array<{
      product: Product;
      qty: number;
      unit: "base";
      cost: number;
      price: string;
      wholesale: string;
    }>,
  ) => void;
}

export function BatchLinesImporterDialog({
  open,
  onOpenChange,
  products,
  canEditCost,
  canEditPrice,
  onImportLines,
}: BatchLinesImporterDialogProps) {
  const [activeTab, setActiveTab] = useState<"paste" | "excel">("paste");
  const [pasteText, setPasteText] = useState("");
  const [parsedLines, setParsedLines] = useState<ParsedImportLine[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Parse pasted raw text lines
  const parsePasteContent = () => {
    if (!pasteText.trim()) {
      toast.error("يرجى لصق نص أو بيانات بنود أولاً");
      return;
    }
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return;

    const results: ParsedImportLine[] = [];

    for (const rawLine of lines) {
      // Split by tab, comma, or 2+ spaces, or semicolon
      let parts = rawLine
        .split(/\t|,|;/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length === 1) {
        // Fallback: split by single whitespace if looks like "code qty cost"
        const spaceParts = rawLine.split(/\s+/).filter(Boolean);
        if (spaceParts.length > 1) {
          parts = spaceParts;
        }
      }

      const identifier = parts[0] || "";
      const rawQty = parts[1] ? Number(parts[1]) : 1;
      const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 1;

      // Try matching product by code, barcode, or name
      const matched =
        findByCode(products, identifier) ||
        products.find(
          (p) =>
            p.name.toLowerCase() === identifier.toLowerCase() ||
            p.name.toLowerCase().includes(identifier.toLowerCase()),
        ) ||
        null;

      const rawCost = parts[2] ? Number(parts[2]) : undefined;
      const cost =
        rawCost !== undefined && Number.isFinite(rawCost)
          ? rawCost
          : matched
            ? Number(matched.cost || 0)
            : 0;

      const rawPrice = parts[3] ? String(parts[3]).trim() : "";
      const rawWholesale = parts[4] ? String(parts[4]).trim() : "";

      results.push({
        rawInput: rawLine,
        product: matched,
        productName: matched ? matched.name : identifier,
        qty,
        cost,
        price: rawPrice || (matched?.price ? String(matched.price) : ""),
        wholesale:
          rawWholesale || (matched?.price_wholesale ? String(matched.price_wholesale) : ""),
      });
    }

    setParsedLines(results);
    const matchedCount = results.filter((r) => r.product !== null).length;
    if (matchedCount > 0) {
      toast.success(`تم التعرف على ${matchedCount} من أصل ${results.length} صنف`);
    } else {
      toast.warning("لم يتم العثور على أي صنف مطابق في قاعدة المخزون الحالية");
    }
  };

  const handleFileUpload = async (file?: File) => {
    if (!file) return;
    setIsProcessing(true);
    try {
      const rows = await readSheet(file);
      if (!rows || !rows.length) {
        toast.error("الملف فارغ أو لا يحتوي على صفوف بيانات صالحة");
        return;
      }

      const results: ParsedImportLine[] = [];
      for (const r of rows) {
        // Support multiple common column headers (Arabic and English)
        const codeOrBarcode =
          str(r["الباركود"]) ||
          str(r["باركود"]) ||
          str(r["الكود"]) ||
          str(r["كود"]) ||
          str(r["Barcode"]) ||
          str(r["barcode"]) ||
          str(r["Code"]) ||
          str(r["code"]);

        const name =
          str(r["الاسم"]) ||
          str(r["اسم الصنف"]) ||
          str(r["الصنف"]) ||
          str(r["Name"]) ||
          str(r["Item"]);

        const matched =
          (codeOrBarcode ? findByCode(products, codeOrBarcode) : null) ||
          (name ? products.find((x) => x.name.toLowerCase() === name.toLowerCase()) : null) ||
          (name ? products.find((x) => x.name.toLowerCase().includes(name.toLowerCase())) : null) ||
          null;

        const quantity =
          num(r["الكمية"]) || num(r["كمية"]) || num(r["Qty"]) || num(r["Quantity"]) || 1;

        const costVal =
          num(r["التكلفة"]) ||
          num(r["سعر الشراء"]) ||
          num(r["Cost"]) ||
          (matched ? Number(matched.cost || 0) : 0);

        const retail =
          str(r["سعر التجزئة"]) ||
          str(r["سعر البيع"]) ||
          str(r["Price"]) ||
          (matched?.price ? String(matched.price) : "");

        const wholesale =
          str(r["سعر الجملة"]) ||
          str(r["جملة"]) ||
          str(r["Wholesale"]) ||
          (matched?.price_wholesale ? String(matched.price_wholesale) : "");

        results.push({
          rawInput: name || codeOrBarcode || "بند ملف",
          product: matched,
          productName: matched ? matched.name : name || codeOrBarcode || "صنف غير معروف",
          qty: quantity,
          cost: costVal,
          price: retail,
          wholesale,
        });
      }

      setParsedLines(results);
      const matchedCount = results.filter((r) => r.product !== null).length;
      toast.success(
        `تمت قراءة ${results.length} سطر: ${matchedCount} مطابق، ${results.length - matchedCount} غير متطابق`,
      );
    } catch {
      toast.error("فشل في قراءة ملف الإكسل");
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeLine = (index: number) => {
    setParsedLines((prev) => prev.filter((_, i) => i !== index));
  };

  const updateLine = (index: number, patch: Partial<ParsedImportLine>) => {
    setParsedLines((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const validLines = useMemo(
    () =>
      parsedLines.filter((l): l is ParsedImportLine & { product: Product } => l.product !== null),
    [parsedLines],
  );

  const invalidLines = useMemo(() => parsedLines.filter((l) => l.product === null), [parsedLines]);

  const handleApply = () => {
    if (!validLines.length) {
      toast.error("لا توجد أصناف مطابقة لإضافتها إلى الفاتورة");
      return;
    }

    const payload = validLines.map((line) => ({
      product: line.product,
      qty: line.qty,
      unit: "base" as const,
      cost: canEditCost ? line.cost : Number(line.product.cost || 0),
      price: canEditPrice ? line.price : "",
      wholesale: canEditPrice ? line.wholesale : "",
    }));

    onImportLines(payload);
    toast.success(`تم إدراج ${payload.length} صنف في الفاتورة بنجاح`);
    onOpenChange(false);
    setParsedLines([]);
    setPasteText("");
  };

  const handleFillSample = () => {
    if (!products.length) return;
    const sample = products
      .slice(0, 3)
      .map((p, idx) => `${p.code || p.name}\t${idx + 2}\t${Number(p.cost || 100)}`);
    setPasteText(sample.join("\n"));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-3xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex flex-col overflow-hidden p-4 sm:p-6"
        dir="rtl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <ClipboardPaste className="size-5 text-primary" />
            استيراد بنود متعددة (لصق مباشر أو ملف Excel)
          </DialogTitle>
          <DialogDescription>
            ألصق أسطر الأصناف المباشرة أو ارفع ملف Excel وسيتم مطابقتها تلقائياً مع المخزون لتعبئة
            سطور الفاتورة.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "paste" | "excel")}>
            <TabsList className="grid grid-cols-2 w-full max-w-sm mb-3">
              <TabsTrigger value="paste" className="gap-2">
                <ClipboardPaste className="size-4" />
                لصق نص مباشر
              </TabsTrigger>
              <TabsTrigger value="excel" className="gap-2">
                <FileSpreadsheet className="size-4" />
                رفع ملف Excel / CSV
              </TabsTrigger>
            </TabsList>

            <TabsContent value="paste" className="space-y-3">
              <div className="flex justify-between items-center text-xs text-muted-foreground">
                <span>
                  الصيغة المقبولة لكل سطر: [الباركود أو الكود أو الاسم] ثم [الكمية] ثم [التكلفة]
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleFillSample}
                  className="h-6 text-xs text-primary"
                >
                  إدراج نموذج تجريبي
                </Button>
              </div>
              <Textarea
                placeholder={`مثال:\n6281001\t5\t1200\n6281002\t10\t450\nحليب نيدو مجفف 900غ\t3\t2800`}
                rows={5}
                className="font-mono text-xs leading-relaxed"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
              <div className="flex justify-end">
                <Button size="sm" onClick={parsePasteContent} className="gap-1.5">
                  <CheckCircle2 className="size-4" />
                  معالجة ومطابقة الأسطر
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="excel" className="space-y-3">
              <div className="border-2 border-dashed border-border rounded-xl p-8 text-center space-y-3 bg-muted/20 hover:bg-muted/30 transition-colors">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files?.[0])}
                />
                <FileSpreadsheet className="size-10 mx-auto text-muted-foreground" />
                <div className="text-sm font-medium">اختر ملف إكسل (.xlsx, .xls, .csv)</div>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  يدعم أعمدة العناوين العربية (الباركود، الاسم، الكمية، التكلفة، سعر البيع) والأعمدة
                  الإنجليزية تلقائياً.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isProcessing}
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-2"
                >
                  <Upload className="size-4" />
                  {isProcessing ? "جارٍ التحليل…" : "اختيار الملف"}
                </Button>
              </div>
            </TabsContent>
          </Tabs>

          {/* Parsed Results Preview */}
          {parsedLines.length > 0 && (
            <div className="space-y-3 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">معاينة البنود المحللة:</span>
                  <Badge variant="default" className="bg-success text-success-foreground text-xs">
                    {validLines.length} صنف متطابق
                  </Badge>
                  {invalidLines.length > 0 && (
                    <Badge variant="destructive" className="text-xs">
                      {invalidLines.length} غير معروف
                    </Badge>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setParsedLines([])}
                  className="h-7 text-xs text-muted-foreground hover:text-destructive"
                >
                  مسح المعاينة
                </Button>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-lg border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted sticky top-0 border-b">
                    <tr>
                      <th className="p-2 text-start">الحالة</th>
                      <th className="p-2 text-start">الصنف بالمخزون</th>
                      <th className="p-2 text-start">الكمية</th>
                      {canEditCost && <th className="p-2 text-start">التكلفة</th>}
                      {canEditPrice && <th className="p-2 text-start">سعر التجزئة</th>}
                      <th className="p-2 text-start w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {parsedLines.map((row, idx) => (
                      <tr
                        key={idx}
                        className={
                          row.product
                            ? "hover:bg-muted/30"
                            : "bg-destructive/5 hover:bg-destructive/10"
                        }
                      >
                        <td className="p-2">
                          {row.product ? (
                            <span className="flex items-center gap-1 text-success font-medium">
                              <CheckCircle2 className="size-3.5" />
                              متطابق
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-destructive font-medium">
                              <AlertCircle className="size-3.5" />
                              غير مسجل
                            </span>
                          )}
                        </td>
                        <td className="p-2">
                          {row.product ? (
                            <div>
                              <div className="font-semibold">{row.product.name}</div>
                              <div
                                className="text-[10px] text-muted-foreground font-mono"
                                dir="ltr"
                              >
                                {row.product.code || row.product.barcode || "—"}
                              </div>
                            </div>
                          ) : (
                            <div className="text-muted-foreground italic">«{row.productName}»</div>
                          )}
                        </td>
                        <td className="p-2 w-20">
                          <Input
                            type="number"
                            min="1"
                            step="any"
                            value={row.qty}
                            disabled={!row.product}
                            onChange={(e) => updateLine(idx, { qty: Number(e.target.value) || 1 })}
                            className="h-7 text-xs w-16"
                          />
                        </td>
                        {canEditCost && (
                          <td className="p-2 w-24">
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.cost}
                              disabled={!row.product}
                              onChange={(e) =>
                                updateLine(idx, { cost: Number(e.target.value) || 0 })
                              }
                              className="h-7 text-xs w-20"
                            />
                          </td>
                        )}
                        {canEditPrice && (
                          <td className="p-2 w-24">
                            <Input
                              type="text"
                              value={row.price}
                              disabled={!row.product}
                              onChange={(e) => updateLine(idx, { price: e.target.value })}
                              className="h-7 text-xs w-20"
                            />
                          </td>
                        )}
                        <td className="p-2 text-center">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeLine(idx)}
                            className="size-6 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {invalidLines.length > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  * سيتم تجاهل الأصناف غير المسجلة تلقائياً عند الإضافة إلى الفاتورة، أو يمكنك
                  إضافتها أولاً من شاشة المخزون.
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="border-t pt-4 sm:justify-between flex-row">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            إلغاء
          </Button>
          <Button
            onClick={handleApply}
            disabled={!validLines.length}
            className="gap-2 bg-primary text-primary-foreground"
          >
            <Package className="size-4" />
            إضافة {validLines.length} صنف إلى الفاتورة
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
