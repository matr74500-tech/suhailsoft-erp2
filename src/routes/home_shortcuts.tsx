import { useConfirmDialog } from "@/components/ConfirmDialog";
import { availableDashboardShortcuts } from "@/lib/dashboard-shortcuts";
import { SECTIONS } from "@/lib/app-sections";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Save, Trash2, Loader2, Move } from "lucide-react";
import { toast } from "sonner";
import { SettingsNav } from "@/components/SettingsNav";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/use-auth";
import { errorMessage } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

import { uniqueChannelName } from "@/lib/realtime";
import {
  isBrowserOffline,
  isOfflineNetworkError,
  offlineActionMessage,
  readOfflineSnapshot,
  useOnlineReload,
  writeOfflineSnapshot,
} from "@/lib/offline/page-cache";
export const Route = createFileRoute("/home_shortcuts")({
  head: () => ({
    meta: [
      { title: "اختصارات الصفحة الرئيسية | نظام المخزون الذكي" },
      {
        name: "description",
        content: "إدارة اختصارات الصفحات المفضلة في الشاشة الرئيسية للمستخدم الحالي.",
      },

      { property: "og:title", content: "اختصارات الصفحة الرئيسية | نظام المخزون الذكي" },
      {
        property: "og:description",
        content: "إدارة اختصارات الصفحات المفضلة في الشاشة الرئيسية للمستخدم الحالي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HomeShortcutsPage,
});

type HomeShortcut = Tables<"home_shortcuts">;

const SHORTCUT_ICONS: { value: string; label: string }[] = [
  { value: "ShoppingCart", label: "عربة تسوق" },
  { value: "Boxes", label: "صناديق" },
  { value: "Users", label: "مستخدمون" },
  { value: "Wallet", label: "محفظة" },
  { value: "CreditCard", label: "بطاقة ائتمان" },
  { value: "FileText", label: "نص ملف" },
  { value: "Tags", label: "علامات" },
  { value: "Barcode", label: "باركود" },
  { value: "Bell", label: "جرس" },
  { value: "Settings", label: "إعدادات" },
];

function HomeShortcutsPage() {
  const { session, canAction, canPage, can } = useAuth();
  const shortcutPages = availableDashboardShortcuts(canPage, can("admin")).filter(
    (item) => !item.search?.voucher,
  );
  const userId = session?.user.id;
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [shortcuts, setShortcuts] = useState<HomeShortcut[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<HomeShortcut>>({});

  const loadData = useCallback(async () => {
    if (!userId) return;
    const cacheKey = "home-shortcuts";
    const loadCached = async () => {
      const cached = await readOfflineSnapshot<HomeShortcut[]>(userId, cacheKey);
      if (cached) setShortcuts(cached);
    };
    if (isBrowserOffline()) {
      await loadCached();
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("home_shortcuts")
        .select("*")
        .eq("user_id", userId)
        .order("sort_order");
      if (error) {
        if (isOfflineNetworkError(error)) await loadCached();
      } else {
        const next = data ?? [];
        setShortcuts(next);
        void writeOfflineSnapshot(userId, cacheKey, next);
      }
    } catch (cause) {
      if (isOfflineNetworkError(cause)) await loadCached();
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadData();
    const channel = supabase
      .channel(uniqueChannelName("home-shortcuts"))
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "home_shortcuts",
          filter: `user_id=eq.${userId}`,
        },
        () => void loadData(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [loadData, userId]);

  useOnlineReload(() => {
    void loadData();
  });

  async function saveShortcut() {
    if (!userId || !canAction("settings.manage")) {
      toast.error("ليس لديك صلاحية إدارة الإعدادات");
      return;
    }
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حفظ الاختصار"));
      return;
    }
    const label = draft.label?.trim() || "";
    const icon = draft.icon?.trim() || "LayoutDashboard";
    const pagePath = draft.page_path?.trim() || "";
    const sortOrder = Number(draft.sort_order) || 0;
    const isVisible = draft.is_visible ?? true;
    if (!pagePath) {
      toast.error("اختر الصفحة");
      return;
    }
    if (!draft.id && !shortcutPages.some((item) => item.to === pagePath)) {
      toast.error("اختر صفحة متاحة لحسابك");
      return;
    }
    if (!label) {
      toast.error("أدخل عنوان الاختصار");
      return;
    }
    setBusy(true);
    try {
      if (draft.id) {
        const { error } = await supabase.rpc("update_home_shortcut", {
          _id: draft.id,
          _label: label,
          _icon: icon,
          _sort_order: sortOrder,
          _is_visible: isVisible,
        });
        if (error) throw error;
        toast.success("تم تعديل الاختصار");
      } else {
        const { error } = await supabase.rpc("add_home_shortcut", {
          _page_path: pagePath,
          _label: label,
          _icon: icon,
          _sort_order: sortOrder,
          _is_visible: isVisible,
        });
        if (error) throw error;
        toast.success("تم إضافة الاختصار");
      }
      setDraft({});
      setEditing(false);
      void loadData();
    } catch (error) {
      toast.error(`تعذر الحفظ: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function deleteShortcut(id: string) {
    if (isBrowserOffline()) {
      toast.error(offlineActionMessage("حذف الاختصار"));
      return;
    }
    if (
      !(await confirmAction({
        title: "تأكيد حذف الاختصار؟",
        description: "سيُزال هذا الاختصار من الصفحة الرئيسية لحسابك الحالي.",
        confirmLabel: "حذف الاختصار",
        variant: "destructive",
      }))
    )
      return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("remove_home_shortcut", {
        _id: id,
      });
      if (error) throw error;
      toast.success("تم حذف الاختصار");
      void loadData();
    } catch (error) {
      toast.error(`تعذر الحذف: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="اختصارات الصفحة الرئيسية" roles={["storekeeper"]}>
      <SettingsNav current="/home_shortcuts" />
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg">اختصارات الصفحة الرئيسية</h2>
            <p className="text-sm text-muted-foreground">
              إدارة اختصارات الصفحات المفضلة التي تظهر في الشاشة الرئيسية لحسابك الحالي.
            </p>
          </div>
          <Button
            onClick={() => {
              setDraft({});
              setEditing(true);
            }}
            disabled={busy || !canAction("settings.manage")}
          >
            <Plus className="size-4 mr-2" /> إضافة اختصار
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="size-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="rounded-xl bg-card p-6 shadow-card space-y-4">
            {editing && (
              <div className="space-y-2 rounded-lg border p-4">
                <h4 className="font-semibold">{draft.id ? "تعديل اختصار" : "إضافة اختصار"}</h4>
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor="shortcut-page">الصفحة</Label>
                    <Select
                      value={draft.page_path || ""}
                      disabled={Boolean(draft.id)}
                      onValueChange={(value) => setDraft({ ...draft, page_path: value })}
                    >
                      <SelectTrigger id="shortcut-page">
                        <SelectValue placeholder="اختر الصفحة" />
                      </SelectTrigger>
                      <SelectContent>
                        {SECTIONS.map((section) => {
                          const pages = shortcutPages.filter((item) => item.group === section.id);
                          return pages.length ? (
                            <SelectGroup key={section.id}>
                              <SelectLabel>{section.label}</SelectLabel>
                              {pages.map((item) => (
                                <SelectItem key={item.id} value={item.to}>
                                  {item.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ) : null;
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="shortcut-title">العنوان</Label>
                    <Input
                      id="shortcut-title"
                      value={draft.label || ""}
                      onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="shortcut-icon">الأيقونة</Label>
                    <Select
                      value={draft.icon || "LayoutDashboard"}
                      onValueChange={(v) => setDraft({ ...draft, icon: v })}
                    >
                      <SelectTrigger id="shortcut-icon">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SHORTCUT_ICONS.map((i) => (
                          <SelectItem key={i.value} value={i.value}>
                            {i.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="shortcut-order">ترتيب العرض</Label>
                    <Input
                      id="shortcut-order"
                      type="number"
                      step="1"
                      value={String(draft.sort_order || 0)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          sort_order: e.target.value ? Number(e.target.value) : 0,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={Boolean(draft.is_visible ?? true)}
                    onCheckedChange={(v: boolean) => setDraft({ ...draft, is_visible: v })}
                  />
                  <span className="text-sm">إظهار الاختصار</span>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() => void saveShortcut()}
                    disabled={busy || !canAction("settings.manage")}
                  >
                    {busy ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Save className="size-4" />
                    )}
                    حفظ
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDraft({});
                      setEditing(false);
                    }}
                    disabled={busy}
                  >
                    إلغاء
                  </Button>
                </div>
              </div>
            )}

            {!editing && (
              <div className="space-y-2">
                <h4 className="font-semibold">الاختصارات الحالية</h4>
                {shortcuts.length === 0 ? (
                  <div className="p-6 text-center text-muted-foreground">
                    لا توجد اختصارات محفوظة. اضغط «إضافة اختصار» لإنشاء واحد جديد.
                  </div>
                ) : (
                  <div className="divide-y">
                    {shortcuts.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-3 p-3">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <span className="text-muted-foreground text-xs shrink-0">
                            {s.sort_order}
                          </span>
                          <span className="font-medium truncate">{s.label}</span>
                          <span className="text-xs text-muted-foreground truncate">
                            {s.page_path}
                          </span>
                          <span className="text-xs text-muted-foreground shrink-0">{s.icon}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs">
                            {s.is_visible ? "مفعل" : "مخفي"}
                          </span>
                          <Button
                            size="icon"
                            variant="outline"
                            onClick={() => {
                              setEditing(true);
                              setDraft({
                                id: s.id,
                                page_path: s.page_path,
                                label: s.label,
                                icon: s.icon,
                                sort_order: s.sort_order,
                                is_visible: s.is_visible,
                              });
                            }}
                            disabled={busy || !canAction("settings.manage")}
                          >
                            <Move className="size-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="destructive"
                            onClick={() => void deleteShortcut(s.id)}
                            disabled={busy}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {confirmDialog}
    </AppShell>
  );
}
