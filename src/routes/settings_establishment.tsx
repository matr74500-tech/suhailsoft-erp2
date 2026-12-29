import { SettingsNav } from "@/components/SettingsNav";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Building2,
  Camera,
  CheckCircle2,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory } from "@/hooks/use-inventory";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  extractClipboardImages,
  isDataImageUrl,
  isLocalPublicImageUrl,
  isRemoteHttpImageUrl,
  resizeImageToDataUrl,
} from "@/lib/image-uploader";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/settings_establishment")({
  head: () => ({
    meta: [
      { title: "بيانات المنشأة والتسويق | نظام المخزون الذكي" },
      { name: "description", content: "إدارة شعار وبيانات المنشأة والعبارات التسويقية." },

      { property: "og:title", content: "بيانات المنشأة والتسويق | نظام المخزون الذكي" },
      { property: "og:description", content: "إدارة شعار وبيانات المنشأة والعبارات التسويقية." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsEstablishmentPage,
});

function SettingsEstablishmentPage() {
  const { can, canAction, session } = useAuth();
  const userId = session?.user.id ?? null;
  const canWrite = can("admin") && canAction("settings.manage");
  const { reload } = useInventory();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [showLogoHelp, setShowLogoHelp] = useState(false);

  const [shopName, setShopName] = useState("");
  const [phone, setPhone] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessActivity, setBusinessActivity] = useState("");
  const [address, setAddress] = useState("");
  const [contactNumbers, setContactNumbers] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [slogansText, setSlogansText] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const applyRow = useCallback((row: Tables<"app_settings"> | null) => {
    setShopName(row?.shop_name ?? "");
    setPhone(row?.phone ?? "");
    setBusinessName(row?.business_name ?? row?.shop_name ?? "");
    setBusinessActivity(row?.business_activity ?? "");
    setAddress(row?.address ?? "");
    setContactNumbers(row?.contact_numbers ?? row?.phone ?? "");
    setLogoUrl(row?.logo_url ?? "");
    const sl = Array.isArray(row?.marketing_slogans)
      ? row.marketing_slogans.filter((item) => typeof item === "string")
      : [];
    setSlogansText(sl.join("\n"));
    setActiveIdx(Math.max(0, Number(row?.active_marketing_slogan_index ?? 0)));
  }, []);

  const load = useCallback(async () => {
    const cacheKey = "settings-establishment";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<Tables<"app_settings">>(userId, cacheKey);
      if (!cached) return false;
      applyRow(cached);
      setLoadError(null);
      return true;
    };
    setLoading(true);
    if (isBrowserOffline()) {
      const found = await loadCached();
      if (!found) setLoadError("لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لبيانات المنشأة.");
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("app_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) {
        if (isOfflineNetworkError(error) && (await loadCached())) {
          setLoading(false);
          return;
        }
        setLoadError(error.message);
        setLoading(false);
        return;
      }
      setLoadError(null);
      applyRow(data);
      if (data) void writeOfflineSnapshot(userId, cacheKey, data);
    } catch (cause) {
      if (isOfflineNetworkError(cause) && (await loadCached())) {
        setLoading(false);
        return;
      }
      setLoadError("تعذر تحميل بيانات المنشأة.");
    }
    setLoading(false);
  }, [applyRow, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useOnlineReload(() => {
    void load();
  });

  async function handleFilePick(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 480);
      setLogoUrl(dataUrl);
      toast.success("تم اختيار وضبط صورة الشعار بنجاح؛ اضغط حفظ لاعتمادها");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تجهيز صورة الشعار");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || loadError) return;
    if (!canWrite) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ بيانات المنشأة"));
      return;
    }
    setBusy(true);
    const slogans = slogansText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const idx = Math.min(Math.max(0, activeIdx), Math.max(0, slogans.length - 1));
    const { error } = await supabase.from("app_settings").upsert({
      id: 1,
      shop_name: shopName.trim(),
      phone: phone.trim() || null,
      business_name: businessName.trim() || null,
      business_activity: businessActivity.trim() || null,
      address: address.trim() || null,
      contact_numbers: contactNumbers.trim() || null,
      logo_url: logoUrl.trim() || null,
      marketing_slogans: slogans,
      active_marketing_slogan_index: slogans.length ? idx : 0,
      updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    await reload();
    toast.success("تم حفظ بيانات المنشأة");
    void load();
  }

  const logoTypeLabel = isDataImageUrl(logoUrl)
    ? "صورة مرفوعة مباشرة (محفوظة في النظام)"
    : isLocalPublicImageUrl(logoUrl)
      ? "ملف محلي داخل مجلد public"
      : isRemoteHttpImageUrl(logoUrl)
        ? "رابط خارجي عبر الإنترنت"
        : logoUrl.trim()
          ? "رابط مخصص"
          : null;

  return (
    <AppShell title="بيانات المنشأة والتسويق" roles={["storekeeper"]}>
      <SettingsNav current="/settings_establishment" />
      <div className="rounded-xl bg-card p-5 shadow-card max-w-2xl space-y-5">
        <div className="flex items-center gap-2">
          <Building2 className="size-5 text-primary" />
          <h2 className="font-bold text-lg">المنشأة والسطر التسويقي</h2>
        </div>
        {loading ? (
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        ) : loadError ? (
          <div className="space-y-2">
            <p role="alert">تعذر تحميل بيانات المنشأة: {loadError}</p>
            <Button variant="outline" onClick={() => void load()}>
              إعادة المحاولة
            </Button>
          </div>
        ) : (
          <form onSubmit={save} className="space-y-5">
            <div className="space-y-2">
              <Label>اسم المحل (مختصر)</Label>
              <Input value={shopName} onChange={(e) => setShopName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>اسم المنشأة/الفرع (للطباعة)</Label>
              <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>النشاط</Label>
              <Input
                value={businessActivity}
                onChange={(e) => setBusinessActivity(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>العنوان</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>أرقام التواصل</Label>
              <Input value={contactNumbers} onChange={(e) => setContactNumbers(e.target.value)} />
            </div>

            {/* Logo upload & preview section */}
            <div
              tabIndex={0}
              onPaste={(e) => {
                const imgs = extractClipboardImages(e.clipboardData);
                if (imgs[0]) {
                  e.preventDefault();
                  void handleFilePick(imgs[0]);
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFilePick(file);
              }}
              className={`space-y-3 rounded-lg border p-4 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                dragOver ? "border-primary bg-primary/5 border-dashed" : "bg-muted/20"
              }`}
            >
              <div className="flex items-center justify-between">
                <Label className="font-semibold text-sm flex items-center gap-1.5">
                  <ImageIcon className="size-4 text-primary" />
                  شعار المنشأة (للفواتير والمستندات المطبوعة)
                </Label>
                <button
                  type="button"
                  onClick={() => setShowLogoHelp((prev) => !prev)}
                  className="text-xs text-primary hover:underline flex items-center gap-1"
                >
                  <HelpCircle className="size-3.5" />
                  {showLogoHelp ? "إخفاء الدليل" : "من أين أجلب الروابط؟"}
                </button>
              </div>

              {/* Logo preview */}
              <div className="flex flex-wrap items-center gap-4">
                <div className="size-24 rounded-lg border-2 border-dashed flex items-center justify-center overflow-hidden bg-background p-1.5 shadow-xs">
                  {logoUrl.trim() ? (
                    <img
                      src={logoUrl.trim()}
                      alt="معاينة الشعار"
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain"
                      onError={() => toast.error("تعذر تحميل صورة الشعار من الرابط المحدد")}
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground text-center px-1">
                      لا يوجد شعار
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-[200px] space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => void handleFilePick(e.target.files?.[0])}
                    />
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleFilePick(e.target.files?.[0])}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploading || busy}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {uploading ? (
                        <Loader2 className="size-4 animate-spin ml-1.5" />
                      ) : (
                        <Upload className="size-4 ml-1.5" />
                      )}
                      رفع شعار من الجهاز
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploading || busy}
                      onClick={() => cameraInputRef.current?.click()}
                      title="التقاط الشعار بالكاميرا"
                    >
                      <Camera className="size-4 ml-1.5" />
                      تصوير
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setLogoUrl("/sample-store-logo.png");
                        toast.info("تم تعيين الشعار التجاري الافتراضي؛ اضغط حفظ لتأكيده");
                      }}
                    >
                      <Sparkles className="size-4 ml-1.5 text-amber-500" />
                      نموذج جاهز
                    </Button>

                    {logoUrl.trim() && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          setLogoUrl("");
                          toast.info("تمت إزالة الشعار");
                        }}
                      >
                        <Trash2 className="size-4 ml-1.5" />
                        إزالة
                      </Button>
                    )}
                  </div>

                  {logoTypeLabel && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CheckCircle2 className="size-3.5 text-emerald-600" />
                      <span>{logoTypeLabel}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Direct URL input */}
              <div className="space-y-1 pt-1">
                <span className="text-xs text-muted-foreground">أو أدخل رابط الشعار مباشرة:</span>
                <Input
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://... أو /logo.png أو data:image/..."
                  className="font-mono text-xs"
                  dir="ltr"
                />
              </div>

              {/* Interactive Help & Guide */}
              {showLogoHelp && (
                <div className="rounded-md border border-primary/20 bg-primary/5 p-3.5 text-xs leading-relaxed space-y-2 text-foreground">
                  <p className="font-semibold text-primary">
                    💡 طرق إضافة الشعار ومصادر روابط الصور:
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground">
                    <li>
                      <strong className="text-foreground">الرفع المباشر من جهازك (الأسهل):</strong>{" "}
                      اضغط على زر <em>"رفع شعار من الجهاز"</em> بالأعلى واختر صورة الشعار من حاسوبك
                      أو هاتفك (PNG أو JPG). يقوم النظام تلقائياً بضغطها وحفظها في قاعدة البيانات دون
                      الحاجة لأي موقع وسيط.
                    </li>
                    <li>
                      <strong className="text-foreground">وضع ملف محلي داخل المشروع:</strong> إذا
                      وضعت صورة في مجلد <code className="font-mono">public/</code> بالمشروع (مثل{" "}
                      <code className="font-mono">public/logo.png</code>)، يمكنك ببساطة كتابة
                      الرابط: <code className="font-mono">/logo.png</code>.
                    </li>
                    <li>
                      <strong className="text-foreground">
                        مواقع استضافة الصور المجانية (للحصول على رابط إنترنت مباشر):
                      </strong>{" "}
                      يمكنك رفع صورتك على مواقع مجانية مثل{" "}
                      <a
                        href="https://postimages.org"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline"
                      >
                        Postimages.org
                      </a>{" "}
                      أو{" "}
                      <a
                        href="https://imgbb.com"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline"
                      >
                        ImgBB.com
                      </a>
                      ، ثم نسخ <strong>"الرابط المباشر (Direct link)"</strong> الذي ينتهي بامتداد
                      صورة مثل <code className="font-mono">.png</code> أو{" "}
                      <code className="font-mono">.jpg</code> ولصقه في حقل الرابط.
                    </li>
                    <li>
                      <strong className="text-foreground">من موقعك أو صفحتك:</strong> افتح صورة
                      شعارك في المتصفح، واضغط عليها بالزر الأيمن للفأرة ثم اختر{" "}
                      <em>"نسخ عنوان الصورة (Copy image address)"</em>.
                    </li>
                  </ol>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>عبارات تسويقية (سطر لكل عبارة)</Label>
              <Textarea
                value={slogansText}
                onChange={(e) => setSlogansText(e.target.value)}
                rows={4}
              />
            </div>
            <div className="space-y-2">
              <Label>رقم العبارة النشطة (يبدأ من 0)</Label>
              <Input
                type="number"
                min={0}
                value={activeIdx}
                onChange={(e) => setActiveIdx(Number(e.target.value) || 0)}
              />
            </div>
            <Button type="submit" disabled={busy || !canWrite}>
              {busy ? (
                <Loader2 className="size-4 animate-spin ml-2" />
              ) : (
                <Save className="size-4 ml-2" />
              )}
              حفظ
            </Button>
          </form>
        )}
      </div>
    </AppShell>
  );
}
