import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BarcodeSvg } from "@/components/BarcodeSvg";
import { Printer, Tag, Settings2, Trash2 } from "lucide-react";
import { formatMoney } from "@/lib/money";

export interface BarcodePrintableItem {
  id?: string | undefined;
  name: string;
  barcode?: string | null | undefined;
  code?: string | null | undefined;
  price?: number | string | null | undefined;
  qty?: number | undefined;
}

interface BarcodeLabelModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: BarcodePrintableItem[];
  defaultStoreName?: string;
}

type LabelPreset = "50x30" | "40x25" | "38x25" | "60x40";

export function BarcodeLabelModal({
  open,
  onOpenChange,
  items,
  defaultStoreName = "سهيل سوفت",
}: BarcodeLabelModalProps) {
  const [storeName, setStoreName] = useState(defaultStoreName);
  const [showStoreName, setShowStoreName] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [preset, setPreset] = useState<LabelPreset>("50x30");
  const [itemCopies, setItemCopies] = useState<Record<string, number>>({});

  // Initialize or read copies per item
  const getCopies = (item: BarcodePrintableItem, idx: number) => {
    const key = item.id || `${item.barcode || item.code || idx}`;
    return itemCopies[key] ?? Math.max(1, Math.min(100, Math.round(item.qty || 1)));
  };

  const setCopies = (key: string, count: number) => {
    setItemCopies((prev) => ({ ...prev, [key]: Math.max(1, Math.min(500, count)) }));
  };

  // Dimensions based on preset in mm
  const dimensions = useMemo(() => {
    switch (preset) {
      case "40x25":
        return { width: "40mm", height: "25mm", barcodeHeight: 24, fontSize: 10 };
      case "38x25":
        return { width: "38mm", height: "25mm", barcodeHeight: 22, fontSize: 9 };
      case "60x40":
        return { width: "60mm", height: "40mm", barcodeHeight: 38, fontSize: 13 };
      case "50x30":
      default:
        return { width: "50mm", height: "30mm", barcodeHeight: 30, fontSize: 11 };
    }
  }, [preset]);

  // Flattened list of individual stickers to print
  const flatLabels = useMemo(() => {
    const list: Array<{ item: BarcodePrintableItem; index: number }> = [];
    items.forEach((item, idx) => {
      const key = item.id || `${item.barcode || item.code || idx}`;
      const copies = itemCopies[key] ?? Math.max(1, Math.min(100, Math.round(item.qty || 1)));
      for (let i = 0; i < copies; i++) {
        list.push({ item, index: i });
      }
    });
    return list;
  }, [items, itemCopies]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-4xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex flex-col overflow-hidden p-4 sm:p-6 print:p-0 print:border-none print:shadow-none print:max-w-none print:m-0"
        dir="rtl"
      >
        {/* Printable section hidden in normal view, displayed during print */}
        <div className="hidden print:block print:w-full print:m-0 print:p-0">
          <style
            dangerouslySetInnerHTML={{
              __html: `
              @media print {
                body * {
                  visibility: hidden !important;
                }
                #thermal-print-area, #thermal-print-area * {
                  visibility: visible !important;
                }
                #thermal-print-area {
                  position: absolute !important;
                  left: 0 !important;
                  top: 0 !important;
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  display: flex !important;
                  flex-wrap: wrap !important;
                  gap: 2mm !important;
                  justify-content: flex-start !important;
                }
                .thermal-label-card {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                  box-sizing: border-box !important;
                  margin: 0 !important;
                  border: 1px dashed #ccc !important;
                }
                @page {
                  margin: 3mm;
                  size: auto;
                }
              }
            `,
            }}
          />
          <div id="thermal-print-area">
            {flatLabels.map(({ item }, idx) => {
              const codeVal = item.barcode || item.code || "";
              return (
                <div
                  key={idx}
                  className="thermal-label-card flex flex-col items-center justify-between p-1 text-center bg-white text-black leading-tight overflow-hidden"
                  style={{
                    width: dimensions.width,
                    height: dimensions.height,
                  }}
                >
                  {showStoreName && storeName && (
                    <div className="text-[9px] font-bold truncate max-w-full border-b border-gray-300 w-full pb-0.5">
                      {storeName}
                    </div>
                  )}
                  <div className="text-[10px] font-semibold truncate max-w-full mt-0.5">
                    {item.name}
                  </div>
                  {codeVal ? (
                    <div className="my-0.5 flex items-center justify-center max-w-full">
                      <BarcodeSvg
                        value={codeVal}
                        height={dimensions.barcodeHeight}
                        fontSize={dimensions.fontSize}
                        width={1.2}
                      />
                    </div>
                  ) : (
                    <div className="text-[9px] text-gray-500 my-auto">بدون باركود</div>
                  )}
                  {showPrice && item.price !== undefined && item.price !== null && (
                    <div className="text-[11px] font-bold text-black border-t border-gray-300 w-full pt-0.5">
                      {formatMoney(Number(item.price))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Dialog interactive UI (hidden during print) */}
        <div className="print:hidden flex flex-col flex-1 overflow-hidden space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Printer className="size-5 text-primary" />
              طباعة ملصقات الباركود والأسعار (طابعات حرارية)
            </DialogTitle>
            <DialogDescription>
              توليد ملصقات باركود حرارية لأصناف الفاتورة بمقاسات متوافقة مع كافة طابعات الملصقات
              (Xprinter, Zebra, Bixolon وغيرها).
            </DialogDescription>
          </DialogHeader>

          {/* Configuration toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-muted/40 p-3 rounded-xl border border-border text-xs">
            <div>
              <Label className="text-xs mb-1 block">مقاس الملصق (العرض × الارتفاع)</Label>
              <Select value={preset} onValueChange={(v) => setPreset(v as LabelPreset)}>
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="50x30">50 × 30 مم (قياسي شائع)</SelectItem>
                  <SelectItem value="40x25">40 × 25 مم (متاجر ومجوهرات)</SelectItem>
                  <SelectItem value="38x25">38 × 25 مم (مدمج)</SelectItem>
                  <SelectItem value="60x40">60 × 40 مم (كبير للطرود والكراتين)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs mb-1 block">اسم المتجر / المنشأة</Label>
              <Input
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="اسم المتجر"
                className="h-8 text-xs bg-background"
              />
            </div>

            <div className="flex items-center gap-4 pt-4 sm:pt-5">
              <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={showStoreName}
                  onChange={(e) => setShowStoreName(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                إظهار اسم المنشأة
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                إظهار سعر البيع
              </label>
            </div>

            <div className="flex flex-col justify-end text-end text-muted-foreground text-xs">
              <span>
                إجمالي الملصقات: <strong className="text-foreground">{flatLabels.length}</strong>{" "}
                ملصق
              </span>
              <span>
                الأصناف المختارة: <strong className="text-foreground">{items.length}</strong> صنف
              </span>
            </div>
          </div>

          {/* Items & Copies Count Table */}
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="bg-muted px-3 py-2 text-xs font-semibold flex justify-between items-center">
              <span>تعديل عدد النسخ لكل صنف</span>
              <span className="text-muted-foreground font-normal">
                يمكنك تقليل أو زيادة عدد الملصقات
              </span>
            </div>
            <div className="max-h-40 overflow-y-auto divide-y divide-border">
              {items.map((item, idx) => {
                const key = item.id || `${item.barcode || item.code || idx}`;
                const copies = getCopies(item, idx);
                return (
                  <div
                    key={key}
                    className="p-2 flex items-center justify-between text-xs hover:bg-muted/30"
                  >
                    <div className="flex items-center gap-2">
                      <Tag className="size-3.5 text-primary" />
                      <span className="font-medium">{item.name}</span>
                      <span className="text-muted-foreground font-mono" dir="ltr">
                        ({item.barcode || item.code || "لا باركود"})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">عدد الملصقات:</span>
                      <Input
                        type="number"
                        min="1"
                        max="500"
                        value={copies}
                        onChange={(e) => setCopies(key, Number(e.target.value) || 1)}
                        className="w-16 h-7 text-xs text-center"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Visual Interactive Preview */}
          <div className="flex-1 overflow-y-auto border border-border rounded-xl p-4 bg-muted/20">
            <div className="text-xs font-semibold mb-3 flex items-center gap-1.5 text-muted-foreground">
              <Settings2 className="size-3.5" />
              معاينة حية لشكل الملصق قبل الطباعة:
            </div>
            <div className="flex flex-wrap gap-3 justify-center sm:justify-start">
              {flatLabels.slice(0, 6).map(({ item }, i) => {
                const codeVal = item.barcode || item.code || "";
                return (
                  <div
                    key={i}
                    className="border-2 border-border shadow-sm rounded bg-white text-black flex flex-col items-center justify-between p-2 text-center"
                    style={{
                      width: "180px",
                      minHeight: "115px",
                    }}
                  >
                    {showStoreName && (
                      <div className="text-[10px] font-bold text-gray-800 border-b border-gray-200 w-full pb-0.5 truncate">
                        {storeName}
                      </div>
                    )}
                    <div className="text-[11px] font-bold text-gray-900 truncate max-w-full my-0.5">
                      {item.name}
                    </div>
                    {codeVal ? (
                      <div className="my-1 flex items-center justify-center">
                        <BarcodeSvg value={codeVal} height={28} fontSize={10} width={1.1} />
                      </div>
                    ) : (
                      <div className="text-[9px] text-gray-400 py-3">بدون باركود</div>
                    )}
                    {showPrice && item.price !== undefined && item.price !== null && (
                      <div className="text-[11px] font-bold text-black border-t border-gray-200 w-full pt-0.5">
                        {formatMoney(Number(item.price))}
                      </div>
                    )}
                  </div>
                );
              })}
              {flatLabels.length > 6 && (
                <div className="flex items-center justify-center p-4 text-xs text-muted-foreground border border-dashed rounded w-36">
                  + {flatLabels.length - 6} ملصق إضافي
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="sm:justify-between flex-row pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              إغلاق
            </Button>
            <Button
              onClick={handlePrint}
              disabled={flatLabels.length === 0}
              className="gap-2 bg-primary text-primary-foreground shadow"
            >
              <Printer className="size-4" />
              طباعة {flatLabels.length} ملصق الآن
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
