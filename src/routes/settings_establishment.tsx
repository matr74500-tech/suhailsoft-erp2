import { SettingsNav } from "@/components/SettingsNav";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Building2, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useInventory } from "@/hooks/use-inventory";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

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
  const { can, canAction } = useAuth();
  const canWrite = can("admin") && canAction("settings.manage");
  const { reload } = useInventory();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [shopName, setShopName] = useState("");
  const [phone, setPhone] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessActivity, setBusinessActivity] = useState("");
  const [address, setAddress] = useState("");
  const [contactNumbers, setContactNumbers] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [slogansText, setSlogansText] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("app_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    setLoadError(error?.message ?? null);
    if (error) {
      setLoading(false);
      return;
    }
    const row = data;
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
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || loadError) return;
    if (!canWrite) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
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

  return (
    <AppShell title="بيانات المنشأة والتسويق" roles={["storekeeper"]}>
      <SettingsNav current="/settings_establishment" />
      <div className="rounded-xl bg-card p-5 shadow-card max-w-2xl space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="size-5 text-primary" />
          <h2 className="font-bold">المنشأة والسطر التسويقي</h2>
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
          <form onSubmit={save} className="space-y-4">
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
            <div className="space-y-2">
              <Label>رابط الشعار (URL)</Label>
              <Input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
              />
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
