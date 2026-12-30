import { useConfirmDialog } from "@/components/ConfirmDialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import type { Tables } from "@/integrations/supabase/types";
import { errorMessage } from "@/lib/utils";
import { getPrivateSnapshot, savePrivateSnapshot } from "@/lib/offline/inventory-cache";
import { isTransientNetworkError } from "@/lib/offline/rpc-queue";
/**
 * loyalty.tsx
 * صفحة إدارة برنامج الولاء والمكافآت للعملاء.
 * المسار: /loyalty
 */

import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Settings, Award, Star, RefreshCw, Edit, Trash2, Plus } from "lucide-react";
import { useState, useMemo, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DEFAULT_LOYALTY_SETTINGS,
  LOYALTY_TIERS,
  type LoyaltySettings,
  type LoyaltyReward,
  type LoyaltyTier,
} from "@/lib/loyalty";
import { useAdvancedOpsSettings } from "@/lib/advanced-ops-settings";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/loyalty")({
  head: () => ({
    meta: [
      {
        title: "برنامج الولاء والمكافآت | نظام المخزون الذكي",
      },
      {
        name: "description",
        content: "إدارة برنامج ولاء العملاء، مستويات العضوية، النقاط، والمكافآت المتاحة للاستبدال.",
      },
    ],
  }),
  component: LoyaltyPage,
});

function LoyaltyPage() {
  const { canPage, canAction, session } = useAuth();
  const { settings: advancedOps } = useAdvancedOpsSettings(session?.user.id);
  const canManage = canPage("loyalty") && canAction("settings.manage");
  const { confirmAction, confirmDialog } = useConfirmDialog();
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<LoyaltySettings>(DEFAULT_LOYALTY_SETTINGS);
  const [rewards, setRewards] = useState<LoyaltyReward[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingReward, setEditingReward] = useState<LoyaltyReward | null>(null);
  const [rewardForm, setRewardForm] = useState<{
    name: string;
    description: string;
    pointsCost: string;
    type: LoyaltyReward["type"];
    value: string;
  } | null>(null);

  const tiers = useMemo(
    () =>
      Object.entries(LOYALTY_TIERS).map(([key, info]) => ({
        key: key as LoyaltyTier,
        ...info,
        threshold: settings.tierThresholds[key as LoyaltyTier],
      })),
    [settings],
  );

  const load = useCallback(async () => {
    if (!canPage("loyalty")) return;
    const userId = session?.user.id;
    let hasCached = false;
    if (userId) {
      const cached = await getPrivateSnapshot<{
        enabled: boolean;
        settings: LoyaltySettings;
        rewards: LoyaltyReward[];
      }>(userId, "loyalty-snapshot");
      if (cached) {
        hasCached = true;
        setEnabled(cached.enabled);
        setSettings(cached.settings);
        setRewards(cached.rewards);
        setReady(true);
      }
    }
    if (!navigator.onLine) return;
    if (!hasCached) setReady(false);
    try {
      const [program, rows] = await Promise.all([
        supabase.from("loyalty_program").select("*").eq("id", 1).single(),
        supabase.from("loyalty_rewards").select("*").order("name"),
      ]);
      if (program.error) throw program.error;
      if (rows.error) throw rows.error;
      const data = program.data;
      const nextSettings: LoyaltySettings = {
        ...DEFAULT_LOYALTY_SETTINGS,
        pointsPerYer: Number(data.points_per_yer),
        minPointsForRedeem: data.min_points,
        yerValuePerPoint: Number(data.yer_per_point),
        maxDiscountPercentFromPoints: Number(data.max_discount_percent),
      };
      const nextRewards = rows.data.map((r) => ({
        ...r,
        pointsCost: r.points_cost,
        type: r.type as LoyaltyReward["type"],
      }));
      setEnabled(data.enabled);
      setSettings(nextSettings);
      setRewards(nextRewards);
      setReady(true);
      if (userId) {
        await savePrivateSnapshot(userId, "loyalty-snapshot", {
          enabled: data.enabled,
          settings: nextSettings,
          rewards: nextRewards,
        });
      }
    } catch (error) {
      if (!isTransientNetworkError(error) || !hasCached) {
        toast.error(`تعذّر تحميل برنامج الولاء: ${errorMessage(error)}`);
      }
    }
  }, [canPage, session?.user.id]);
  useEffect(() => {
    void load();
    const handleOnline = () => void load();
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [load]);

  async function handleSaveSettings() {
    if (!ready || !canManage || saving) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("loyalty_program")
        .update({
          enabled,
          points_per_yer: settings.pointsPerYer,
          min_points: settings.minPointsForRedeem,
          yer_per_point: settings.yerValuePerPoint,
          max_discount_percent: settings.maxDiscountPercentFromPoints,
        })
        .eq("id", 1)
        .select("id")
        .single();
      if (error) throw error;
      toast.success("تم حفظ إعدادات برنامج الولاء");
    } catch (error) {
      toast.error(`فشل حفظ الإعدادات: ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  function addReward() {
    setRewardForm({
      name: "",
      description: "",
      pointsCost: "",
      type: "discount_percent",
      value: "",
    });
    setEditingReward(null);
  }

  function editReward(reward: LoyaltyReward) {
    setEditingReward(reward);
    setRewardForm({
      name: reward.name,
      description: reward.description,
      pointsCost: String(reward.pointsCost),
      type: reward.type,
      value: String(reward.value),
    });
  }

  async function updateReward(
    id: string | undefined,
    payload: Omit<Tables<"loyalty_rewards">, "id">,
  ) {
    if (!ready || !canManage || saving) return false;
    setSaving(true);
    try {
      const table = supabase.from("loyalty_rewards");
      const query = id ? table.update(payload).eq("id", id) : table.insert(payload);
      const { data, error } = await query.select().single();
      if (error) throw error;
      const reward = {
        ...data,
        pointsCost: data.points_cost,
        type: data.type as LoyaltyReward["type"],
      };
      setRewards((previous) =>
        id ? previous.map((item) => (item.id === id ? reward : item)) : [...previous, reward],
      );
      toast.success("تم حفظ المكافأة");
      return true;
    } catch (error) {
      toast.error(`تعذّر حفظ المكافأة: ${errorMessage(error)}`);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function deleteReward(id: string) {
    if (!canManage || !ready || saving) return;
    if (
      !(await confirmAction({
        title: "هل تريد حذف هذه المكافأة؟",
        description: "سيتم حذف المكافأة نهائيًا إذا لم تكن مرتبطة بفاتورة.",
        confirmLabel: "حذف المكافأة",
        variant: "destructive",
      }))
    )
      return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("loyalty_rewards")
        .delete()
        .eq("id", id)
        .select("id")
        .single();
      if (error) throw error;
      setRewards((prev) => prev.filter((reward) => reward.id !== id));
      toast.success("تم حذف المكافأة");
    } catch (error) {
      toast.error(`تعذّر الحذف. إذا كانت المكافأة مرتبطة بفاتورة، عطّلها. ${errorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function saveReward() {
    if (!rewardForm) return;
    const name = rewardForm.name.trim();
    const description = rewardForm.description.trim();
    const points_cost = Number(rewardForm.pointsCost);
    const value = Number(rewardForm.value);
    if (
      !name ||
      !description ||
      !Number.isInteger(points_cost) ||
      points_cost <= 0 ||
      !Number.isFinite(value) ||
      value <= 0
    ) {
      toast.error("أدخل اسمًا ووصفًا وقيمة صالحة وعدد نقاط صحيحًا");
      return;
    }
    if (
      await updateReward(editingReward?.id, {
        name,
        description,
        points_cost,
        value,
        type: rewardForm.type,
        active: editingReward?.active ?? true,
      })
    )
      cancelReward();
  }

  function cancelReward() {
    setRewardForm(null);
    setEditingReward(null);
  }

  function toggleReward(id: string) {
    const reward = rewards.find((item) => item.id === id);
    if (reward)
      void updateReward(id, {
        name: reward.name,
        description: reward.description,
        points_cost: reward.pointsCost,
        type: reward.type,
        value: reward.value,
        active: !reward.active,
      });
  }

  return (
    <AppShell title="برنامج الولاء والمكافآت">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">برنامج الولاء والمكافآت</h1>
            <p className="text-muted-foreground">
              إدارة نقاط الولاء، مستويات العضوية، والمكافآت المتاحة للعملاء.
            </p>
          </div>
          <Button onClick={handleSaveSettings} disabled={saving || !ready || !canManage}>
            {saving ? "جارٍ الحفظ..." : "حفظ الإعدادات"}
          </Button>
        </div>

        {!advancedOps.loyaltyRewardsProgram && (
          <div className="rounded-xl border border-warning/40 bg-warning/10 p-3.5 text-xs text-warning-foreground flex items-center justify-between gap-2">
            <span>تنبيه: ميزة برنامج الولاء والمكافآت معطلة حالياً في صفحة الإعدادات المتقدمة.</span>
          </div>
        )}

        {!ready && (
          <Button variant="outline" onClick={() => void load()}>
            إعادة تحميل الإعدادات
          </Button>
        )}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={enabled}
            disabled={!ready || !canManage || saving}
            onChange={(event) => setEnabled(event.target.checked)}
          />{" "}
          تفعيل اكتساب النقاط واستبدالها للعمليات الجديدة
        </label>
        <p className="text-sm text-muted-foreground">
          تُحتسب النقاط عند الترحيل. مكافآت الخصم قابلة للاستبدال من البيع السريع، ويعدّل المرتجع
          المرتبط رصيد النقاط. مكافآت المنتج المجاني والقسائم تُدار هنا دون تطبيق تلقائي.
        </p>
        {/* إعدادات البرنامج */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="size-5" /> إعدادات برنامج الولاء
            </CardTitle>
            <CardDescription>
              حدد طريقة اكتساب العملاء للنقاط وقيمتها وحد الاستبدال.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>نقاط لكل ريال يتم إنفاقه</Label>
                <Input
                  type="number"
                  value={String(settings.pointsPerYer)}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, pointsPerYer: Number(e.target.value) || 1 }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  عدد النقاط التي يكسبها العميل مقابل كل ريال ينفقه.
                </p>
              </div>
              <div className="space-y-2">
                <Label>حد أدنى للنقاط للاسترداد</Label>
                <Input
                  type="number"
                  value={String(settings.minPointsForRedeem)}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      minPointsForRedeem: Number(e.target.value) || 100,
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">أقل عدد نقاط يمكن للعميل استبدالها.</p>
              </div>
              <div className="space-y-2">
                <Label>قيمة النقطة الواحدة (ريال)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={String(settings.yerValuePerPoint)}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, yerValuePerPoint: Number(e.target.value) || 0.1 }))
                  }
                />
                <p className="text-xs text-muted-foreground">قيمة كل نقطة عند استبدالها بمكافأة.</p>
              </div>
              <div className="space-y-2">
                <Label>الحد الأقصى للخصم بالنقاط (%)</Label>
                <Input
                  type="number"
                  value={String(settings.maxDiscountPercentFromPoints)}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      maxDiscountPercentFromPoints: Number(e.target.value) || 20,
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  النسبة المئوية القصوى من قيمة الفاتورة التي يمكن دفعها بالنقاط.
                </p>
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label className="font-medium">مستويات العضوية</Label>
              <div className="grid gap-3 md:grid-cols-4">
                {tiers.map((tier) => (
                  <Card
                    key={tier.key}
                    className={`p-4 border ${
                      tier.key === "diamond"
                        ? "ring-1 ring-blue-500"
                        : tier.key === "gold"
                          ? "ring-1 ring-amber-500"
                          : ""
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className={`font-bold ${tier.color}`}>{tier.label}</span>
                      <span className="text-xs font-mono text-muted-foreground">
                        {tier.threshold.toLocaleString()} نقطة
                      </span>
                    </div>
                    <div className="space-y-1 text-xs">
                      {tier.benefits.map((b) => (
                        <div key={b} className="flex items-center gap-1">
                          <Star className="size-3 text-warning-foreground" />
                          <span>{b}</span>
                        </div>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* المكافآت */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Award className="size-5" /> المكافآت المتاحة للاستبدال
            </CardTitle>
            <CardDescription>المكافآت التي يمكن للعملاء استبدال نقاطهم بها.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Button
                onClick={addReward}
                disabled={rewardForm !== null || !ready || !canManage || saving}
                variant="outline"
                size="sm"
              >
                <Plus className="size-4 mr-1" /> إضافة مكافأة جديدة
              </Button>
            </div>

            {rewardForm && (
              <Card className="p-4 border-dashed">
                <CardHeader>
                  <CardTitle>{editingReward ? "تعديل مكافأة" : "إضافة مكافأة جديدة"}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="space-y-2">
                      <Label>اسم المكافأة</Label>
                      <Input
                        value={rewardForm.name}
                        onChange={(e) =>
                          setRewardForm((f) => (f ? { ...f, name: e.target.value } : f))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>تكلفة النقاط</Label>
                      <Input
                        type="number"
                        value={rewardForm.pointsCost}
                        onChange={(e) =>
                          setRewardForm((f) => (f ? { ...f, pointsCost: e.target.value } : f))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>نوع المكافأة</Label>
                      <Select
                        value={rewardForm.type}
                        onValueChange={(v) =>
                          setRewardForm((f) => (f ? { ...f, type: v as LoyaltyReward["type"] } : f))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="discount_percent">خصم بنسبة مئوية</SelectItem>
                          <SelectItem value="discount_fixed">خصم بمبلغ ثابت</SelectItem>
                          <SelectItem value="free_product">منتج مجاني</SelectItem>
                          <SelectItem value="voucher">قسيمة شراء</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>الوصف</Label>
                    <Input
                      value={rewardForm.description}
                      onChange={(e) =>
                        setRewardForm((f) => (f ? { ...f, description: e.target.value } : f))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>القيمة</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={rewardForm.value}
                      onChange={(e) =>
                        setRewardForm((f) => (f ? { ...f, value: e.target.value } : f))
                      }
                    />
                  </div>
                </CardContent>
                <CardFooter>
                  <Button variant="outline" onClick={cancelReward}>
                    إلغاء
                  </Button>
                  <Button onClick={saveReward} disabled={!ready || !canManage || saving}>
                    {editingReward ? "تعديل" : "إضافة"}
                  </Button>
                </CardFooter>
              </Card>
            )}

            <div className="divide-y">
              {rewards.map((reward) => (
                <div key={reward.id} className="flex items-center justify-between p-3">
                  <div className="flex-1">
                    <div className="font-medium">{reward.name}</div>
                    <div className="text-xs text-muted-foreground">{reward.description}</div>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono font-bold">
                      {reward.pointsCost.toLocaleString()} نقطة
                    </span>
                    <Badge variant={reward.active ? "default" : "secondary"}>
                      {reward.active ? "نشط" : "معطل"}
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => editReward(reward)}
                      disabled={rewardForm !== null || !ready || !canManage || saving}
                    >
                      <Edit className="size-3" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleReward(reward.id)}
                      disabled={rewardForm !== null || !ready || !canManage || saving}
                    >
                      {reward.active ? "تعطيل" : "تفعيل"}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => deleteReward(reward.id)}
                      disabled={rewardForm !== null || !ready || !canManage || saving}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
              ))}
              {rewards.length === 0 && (
                <div className="p-8 text-center text-muted-foreground">
                  لا توجد مكافآت مضافة بعد.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      {confirmDialog}
    </AppShell>
  );
}
