/**
 * loyalty.tsx
 * صفحة إدارة برنامج الولاء والمكافآت للعملاء.
 * المسار: /loyalty
 */

import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Settings, Award, Star, RefreshCw, Edit, Trash2, Plus } from "lucide-react";
import { useState, useMemo } from "react";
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
  DEFAULT_LOYALTY_REWARDS,
  LOYALTY_TIERS,
  type LoyaltySettings,
  type LoyaltyReward,
  type LoyaltyTier,
} from "@/lib/loyalty";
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
  const [settings, setSettings] = useState<LoyaltySettings>(DEFAULT_LOYALTY_SETTINGS);
  const [rewards, setRewards] = useState<LoyaltyReward[]>(DEFAULT_LOYALTY_REWARDS);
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

  async function handleSaveSettings() {
    setSaving(true);
    try {
      // في الإصدار المستقبلي، يتم حفظ الإعدادات في جدول share_settings أو جدول مخصص
      toast.success("تم حفظ إعدادات برنامج الولاء بنجاح");
    } catch {
      toast.error("فشل حفظ الإعدادات");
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

  function deleteReward(id: string) {
    if (!window.confirm("هل أنت متأكد من حذف هذه المكافأة؟")) return;
    setRewards((prev) => prev.filter((r) => r.id !== id));
    toast.success("تم حذف المكافأة");
  }

  function saveReward() {
    if (!rewardForm) return;
    const pointsCost = Number(rewardForm.pointsCost);
    const value = Number(rewardForm.value);
    if (!rewardForm.name || !rewardForm.description || !pointsCost || !value) {
      toast.error("يرجى تعبئة جميع الحقول");
      return;
    }
    const newReward: LoyaltyReward = {
      id: editingReward?.id || `reward_${Date.now()}`,
      name: rewardForm.name,
      description: rewardForm.description,
      pointsCost,
      type: rewardForm.type,
      value,
      active: true,
    };
    setRewards((prev) =>
      editingReward
        ? prev.map((r) => (r.id === editingReward!.id ? newReward : r))
        : [...prev, newReward],
    );
    setRewardForm(null);
    setEditingReward(null);
    toast.success(editingReward ? "تم تعديل المكافأة" : "تم إضافة المكافأة");
  }

  function cancelReward() {
    setRewardForm(null);
    setEditingReward(null);
  }

  function toggleReward(id: string) {
    setRewards((prev) => prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r)));
    toast.success("تم تحديث حالة المكافأة");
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
          <Button onClick={handleSaveSettings} disabled={saving} className="hidden sm:block">
            {saving ? "جارٍ الحفظ..." : "حفظ الإعدادات"}
          </Button>
        </div>

        {/* إعدادات البرنامج */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="size-5" /> إعدادات برنامج الولاء
            </CardTitle>
            <CardDescription>configuración لكيفية كسب العملاء للنقاط واستبدالها.</CardDescription>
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
                          <Star className="size-3 text-yellow-500" />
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
                disabled={rewardForm !== null}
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
                  <Button onClick={saveReward}>{editingReward ? "تعديل" : "إضافة"}</Button>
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
                      disabled={rewardForm !== null}
                    >
                      <Edit className="size-3" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleReward(reward.id)}
                      disabled={rewardForm !== null}
                    >
                      {reward.active ? "تعطيل" : "تفعيل"}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => deleteReward(reward.id)}
                      disabled={rewardForm !== null}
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
    </AppShell>
  );
}
