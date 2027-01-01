import { useEffect, useMemo, useState } from "react";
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
import { Printer, Tag, Settings2 } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { supabase } from "@/integrations/supabase/client";
import { normalizeBarcodeLabelSetting } from "@/lib/barcode-label-settings";

export interface BarcodePrintableItem {
  id?: string | undefined;
  name: string;
  barcode?: string | null | undefined;
  code?: string | null | undefined;
  price?: number | string | null | undefined;
  qty?: number | undefined;
  category?: string | null | undefined;
}

interface BarcodeLabelModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: BarcodePrintableItem[];
  defaultStoreName?: string;
  defaultPhone?: string;
}

type LabelPreset = "50x30" | "40x25" | "38x25" | "60x40" | "70x35" | "100x50";
type LabelOrientation = "portrait" | "landscape";
type LabelTemplate = "standard" | "minimal" | "large_price" | "box_sticker";

export function BarcodeLabelModal({
  open,
  onOpenChange,
  items,
  defaultStoreName = "سهيل سوفت",
  defaultPhone = "",
}: BarcodeLabelModalProps) {
  const [storeName, setStoreName] = useState(defaultStoreName);
  const [phone, setPhone] = useState(defaultPhone);
  const [showStoreName, setShowStoreName] = useState(true);
  const [showPhone, setShowPhone] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showCode, setShowCode] = useState(true);
  const [showCategory, setShowCategory] = useState(false);
  const [preset, setPreset] = useState<LabelPreset>("50x30");
  const [orientation, setOrientation] = useState<LabelOrientation>("portrait");
  const [template, setTemplate] = useState<LabelTemplate>("standard");
  const [itemCopies, setItemCopies] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.resolve(supabase.from("barcode_label_settings").select("*").limit(1))
      .then(({ data }) => {
        if (!active) return;
        const row = Array.isArray(data) ? data[0] : data;
        if (!row) return;
        const cfg = normalizeBarcodeLabelSetting(row);
        if (cfg.shop_name.trim()) setStoreName(cfg.shop_name);
        setPhone(cfg.phone ?? "");
        if (cfg.phone.trim()) setShowPhone(true);
        setShowPrice(cfg.price_source !== "none");
      })
      .catch(() => {
        // Keep current local modal state if offline or settings unavailable.
      });
    return () => {
      active = false;
    };
  }, [open]);

  const getCopies = (item: BarcodePrintableItem, idx: number) => {
    const key = item.id || `${item.barcode || item.code || idx}`;
    return itemCopies[key] ?? Math.max(1, Math.min(100, Math.round(item.qty || 1)));
  };

  const setCopies = (key: string, count: number) => {
    setItemCopies((prev) => ({ ...prev, [key]: Math.max(1, Math.min(500, count)) }));
  };

  // Dimensions based on preset and orientation in mm
  const dimensions = useMemo(() => {
    let w = 50;
    let h = 30;
    switch (preset) {
      case "40x25":
        w = 40;
        h = 25;
        break;
      case "38x25":
        w = 38;
        h = 25;
        break;
      case "60x40":
        w = 60;
        h = 40;
        break;
      case "70x35":
        w = 70;
        h = 35;
        break;
      case "100x50":
        w = 100;
        h = 50;
        break;
      case "50x30":
      default:
        w = 50;
        h = 30;
        break;
    }

    if (orientation === "landscape") {
      const temp = w;
      w = h;
      h = temp;
    }

    return {
      width: `${w}mm`,
      height: `${h}mm`,
      barcodeHeight: h > 35 ? 36 : h > 25 ? 26 : 20,
      fontSize: h > 35 ? 12 : h > 25 ? 10 : 9,
    };
  }, [preset, orientation]);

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
        className="max-w-5xl max-h-[min(90dvh,calc(100dvh-1rem))] flex flex-col overflow-hidden p-4 sm:p-6 print:p-0 print:border-none print:shadow-none print:max-w-none print:m-0"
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
                  gap: 1.5mm !important;
                  justify-content: flex-start !important;
                }
                .thermal-label-card {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                  box-sizing: border-box !important;
                  margin: 0 !important;
                  border: 1px dashed #bbb !important;
                }
                @page {
                  margin: 2mm;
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
                  {/* Template rendering */}
                  {template === "minimal" && (
                    <>
                      <div className="text-[10px] font-bold truncate max-w-full">{item.name}</div>
                      {showPhone && phone.trim() && (
                        <div className="text-[8px] font-semibold truncate max-w-full" dir="ltr">
                          {phone.trim()}
                        </div>
                      )}
                      {codeVal ? (
                        <div className="my-auto flex items-center justify-center max-w-full">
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
                      {showCode && codeVal && <div className="text-[8px] font-mono">{codeVal}</div>}
                    </>
                  )}

                  {template === "large_price" && (
                    <>
                      {showStoreName && storeName && (
                        <div className="text-[8px] font-semibold truncate max-w-full w-full">
                          {storeName}
                        </div>
                      )}
                      {showPhone && phone.trim() && (
                        <div className="text-[8px] font-semibold truncate max-w-full" dir="ltr">
                          {phone.trim()}
                        </div>
                      )}
                      <div className="text-[9px] truncate max-w-full">{item.name}</div>
                      {showPrice && item.price !== undefined && item.price !== null && (
                        <div className="text-[14px] font-extrabold text-black my-0.5">
                          {formatMoney(Number(item.price))}
                        </div>
                      )}
                      {codeVal ? (
                        <div className="flex items-center justify-center max-w-full">
                          <BarcodeSvg
                            value={codeVal}
                            height={dimensions.barcodeHeight - 4}
                            fontSize={9}
                            width={1.1}
                          />
                        </div>
                      ) : null}
                    </>
                  )}

                  {template === "box_sticker" && (
                    <>
                      <div className="flex justify-between w-full border-b border-gray-400 pb-0.5 text-[8px] font-bold">
                        <span>{storeName}</span>
                        {showCategory && item.category ? (
                          <span>{item.category}</span>
                        ) : showPhone && phone.trim() ? (
                          <span dir="ltr">{phone.trim()}</span>
                        ) : null}
                      </div>
                      <div className="text-[11px] font-bold truncate max-w-full my-0.5">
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
                      ) : null}
                      <div className="flex justify-between w-full border-t border-gray-400 pt-0.5 text-[10px] font-bold">
                        {showCode && <span>كود: {codeVal}</span>}
                        {showPrice && item.price !== undefined && item.price !== null && (
                          <span>{formatMoney(Number(item.price))}</span>
                        )}
                      </div>
                    </>
                  )}

                  {template === "standard" && (
                    <>
                      {showStoreName && storeName && (
                        <div className="text-[9px] font-bold truncate max-w-full border-b border-gray-300 w-full pb-0.5">
                          {storeName}
                        </div>
                      )}
                      {showPhone && phone.trim() && (
                        <div className="text-[8px] font-semibold truncate max-w-full" dir="ltr">
                          {phone.trim()}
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
                    </>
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
              طباعة ملصقات الباركود والأسعار الاحترافية
            </DialogTitle>
            <DialogDescription>
              توفير قوالب متعددة، مقاسات أفقية وعمودية، وطباعة حرارية متوافقة مع كافة الأجهزة.
            </DialogDescription>
          </DialogHeader>

          {/* Configuration toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-6 gap-2.5 bg-muted/40 p-3 rounded-xl border border-border text-xs">
            <div>
              <Label className="text-xs mb-1 block">قالب الملصق</Label>
              <Select value={template} onValueChange={(v) => setTemplate(v as LabelTemplate)}>
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">قياسي (متجر + اسم + باركود + سعر)</SelectItem>
                  <SelectItem value="minimal">مبسط (اسم + باركود فقط)</SelectItem>
                  <SelectItem value="large_price">سعر بارز (سعر كبير + باركود)</SelectItem>
                  <SelectItem value="box_sticker">كرتون / طرد (شامل الفئة والكود)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs mb-1 block">المقاس القياسي</Label>
              <Select value={preset} onValueChange={(v) => setPreset(v as LabelPreset)}>
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="50x30">50 × 30 مم (قياسي شائع)</SelectItem>
                  <SelectItem value="40x25">40 × 25 مم (متاجر ومجوهرات)</SelectItem>
                  <SelectItem value="38x25">38 × 25 مم (مدمج)</SelectItem>
                  <SelectItem value="60x40">60 × 40 مم (متوسط)</SelectItem>
                  <SelectItem value="70x35">70 × 35 مم (عريض)</SelectItem>
                  <SelectItem value="100x50">100 × 50 مم (شحن وكراتين)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs mb-1 block">الاتجاه</Label>
              <Select
                value={orientation}
                onValueChange={(v) => setOrientation(v as LabelOrientation)}
              >
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="portrait">عمودي (Portrait)</SelectItem>
                  <SelectItem value="landscape">أفقي (Landscape)</SelectItem>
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

            <div>
              <Label className="text-xs mb-1 block">رقم الهاتف (اختياري)</Label>
              <Input
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="777123456"
                className="h-8 text-xs bg-background"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={showStoreName}
                  onChange={(e) => setShowStoreName(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                المنشأة
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={showPhone}
                  onChange={(e) => setShowPhone(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                الهاتف
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                السعر
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={showCode}
                  onChange={(e) => setShowCode(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                الكود
              </label>
            </div>
          </div>

          {/* Items & Copies Count Table */}
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="bg-muted px-3 py-2 text-xs font-semibold flex justify-between items-center">
              <span>تعديل عدد النسخ لكل صنف ({items.length} صنف مختار)</span>
              <span className="text-muted-foreground font-normal">
                إجمالي الملصقات: <strong className="text-foreground">{flatLabels.length}</strong>{" "}
                ملصق
              </span>
            </div>
            <div className="max-h-36 overflow-y-auto divide-y divide-border">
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
                      <span className="text-muted-foreground">النسخ:</span>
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
                      width: orientation === "landscape" ? "200px" : "150px",
                      minHeight: "110px",
                    }}
                  >
                    {template === "standard" && (
                      <>
                        {showStoreName && (
                          <div className="text-[10px] font-bold text-gray-800 border-b border-gray-200 w-full pb-0.5 truncate">
                            {storeName}
                          </div>
                        )}
                        {showPhone && phone.trim() && (
                          <div
                            className="text-[9px] font-semibold text-gray-700 truncate max-w-full"
                            dir="ltr"
                          >
                            {phone.trim()}
                          </div>
                        )}
                        <div className="text-[11px] font-bold text-gray-900 truncate max-w-full my-0.5">
                          {item.name}
                        </div>
                        {codeVal ? (
                          <div className="my-1 flex items-center justify-center">
                            <BarcodeSvg value={codeVal} height={26} fontSize={10} width={1.1} />
                          </div>
                        ) : (
                          <div className="text-[9px] text-gray-400 py-3">بدون باركود</div>
                        )}
                        {showPrice && item.price !== undefined && item.price !== null && (
                          <div className="text-[11px] font-bold text-black border-t border-gray-200 w-full pt-0.5">
                            {formatMoney(Number(item.price))}
                          </div>
                        )}
                      </>
                    )}

                    {template === "minimal" && (
                      <>
                        <div className="text-[11px] font-bold text-gray-900 truncate max-w-full">
                          {item.name}
                        </div>
                        {showPhone && phone.trim() && (
                          <div
                            className="text-[9px] font-semibold text-gray-700 truncate max-w-full"
                            dir="ltr"
                          >
                            {phone.trim()}
                          </div>
                        )}
                        {codeVal ? (
                          <div className="my-auto flex items-center justify-center">
                            <BarcodeSvg value={codeVal} height={32} fontSize={10} width={1.1} />
                          </div>
                        ) : (
                          <div className="text-[9px] text-gray-400 py-4">بدون باركود</div>
                        )}
                        {showCode && codeVal && (
                          <div className="text-[9px] font-mono text-gray-600">{codeVal}</div>
                        )}
                      </>
                    )}

                    {template === "large_price" && (
                      <>
                        {showStoreName && (
                          <div className="text-[9px] font-semibold text-gray-700 truncate w-full">
                            {storeName}
                          </div>
                        )}
                        {showPhone && phone.trim() && (
                          <div
                            className="text-[9px] font-semibold text-gray-700 truncate max-w-full"
                            dir="ltr"
                          >
                            {phone.trim()}
                          </div>
                        )}
                        <div className="text-[10px] truncate max-w-full">{item.name}</div>
                        {showPrice && item.price !== undefined && item.price !== null && (
                          <div className="text-[13px] font-extrabold text-black my-0.5">
                            {formatMoney(Number(item.price))}
                          </div>
                        )}
                        {codeVal ? (
                          <div className="flex items-center justify-center">
                            <BarcodeSvg value={codeVal} height={22} fontSize={9} width={1.0} />
                          </div>
                        ) : null}
                      </>
                    )}

                    {template === "box_sticker" && (
                      <>
                        <div className="flex justify-between w-full border-b border-gray-300 pb-0.5 text-[9px] font-bold">
                          <span>{storeName}</span>
                          <span>
                            {showPhone && phone.trim() ? phone.trim() : item.category || "صنف عام"}
                          </span>
                        </div>
                        <div className="text-[11px] font-bold truncate max-w-full my-0.5">
                          {item.name}
                        </div>
                        {codeVal ? (
                          <div className="my-1 flex items-center justify-center">
                            <BarcodeSvg value={codeVal} height={26} fontSize={10} width={1.1} />
                          </div>
                        ) : null}
                        <div className="flex justify-between w-full border-t border-gray-300 pt-0.5 text-[10px] font-bold">
                          <span>{codeVal}</span>
                          {showPrice && item.price !== undefined && item.price !== null && (
                            <span>{formatMoney(Number(item.price))}</span>
                          )}
                        </div>
                      </>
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
