/**
 * LoyaltyCard.tsx
 * مكون عرض بطاقة ولاء العميل مع النقاط والمستوى والمكافآت.
 * يمكن إدراجه في أي صفحة عميل أو في نقطة البيع.
 */

import { useState } from "react";
import { Award, Star, ArrowRight, CheckCircle2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import {
  LOYALTY_TIERS,
  getTierFromPoints,
  getTierInfo,
  DEFAULT_LOYALTY_SETTINGS,
  type LoyaltySettings,
  type CustomerLoyaltyProfile,
} from "@/lib/loyalty";
import { Button } from "@/components/ui/button";

type LoyaltyCardProps = {
  profile: CustomerLoyaltyProfile;
  settings?: LoyaltySettings;
  onRedeemPoints?: (points: number) => void;
  className?: string;
};

export function LoyaltyCard({
  profile,
  settings = DEFAULT_LOYALTY_SETTINGS,
  onRedeemPoints,
  className,
}: LoyaltyCardProps) {
  const tierInfo = getTierInfo(profile.tier);
  const nextTierThreshold =
    profile.tier === "diamond"
      ? null
      : Object.values(LOYALTY_TIERS).find((t) => t.threshold > profile.totalPoints)?.threshold;
  const progressPercent = nextTierThreshold
    ? Math.min(100, (profile.totalPoints / nextTierThreshold) * 100)
    : 100;

  const [redeemDialog, setRedeemDialog] = useState<boolean>(false);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);

  const maxDiscount = settings.maxDiscountPercentFromPoints;

  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="flex items-center gap-2">
          <Award className="size-5" />
          بطاقة الولاء
        </CardTitle>
        <Badge variant="outline" className="text-xs uppercase tracking-wider">
          {tierInfo.label}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* مستوى.current and next tier */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1">
            <div className="text-xs text-muted-foreground">المستوى الحالي</div>
            <div className="flex items-center gap-2">
              <span className={`font-bold ${tierInfo.color}`}>{tierInfo.label}</span>
              <span className="text-xs text-muted-foreground">
                ({profile.totalPoints.toLocaleString()} نقطة)
              </span>
            </div>
          </div>
          {nextTierThreshold && (
            <div className="flex-1">
              <div className="text-xs text-muted-foreground text-right">المستوى التالي</div>
              <div className="text-right">
                <span className="font-bold">
                  {getTierInfo("silver").label} — {nextTierThreshold.toLocaleString()} نقطة
                </span>
              </div>
              <Progress value={progressPercent} className="mt-1 h-1.5" />
            </div>
          )}
        </div>

        <Separator className="my-2" />

        {/* Points summary */}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="p-3 rounded-lg bg-muted/50">
            <div className="text-xs text-muted-foreground">النقاط الإجمالية</div>
            <div className="font-bold text-lg tabular-nums">
              {profile.totalPoints.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-muted/50">
            <div className="text-xs text-muted-foreground">النقاط المتاحة</div>
            <div className="font-bold text-lg text-success tabular-nums">
              {profile.availablePoints.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-muted/50">
            <div className="text-xs text-muted-foreground">النقاط المستردة</div>
            <div className="font-bold text-lg tabular-nums">
              {profile.redeemedPoints.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs text-muted-foreground">المبلغ المنفق إجمالياً</div>
          <div className="text-sm font-bold">{profile.totalSpent.toLocaleString("ar")} ريال</div>
        </div>

        {/* Redeem section */}
        <div className="pt-2 border-t">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium">استبدال النقاط بمكافأة</div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRedeemDialog(true)}
              disabled={profile.availablePoints < settings.minPointsForRedeem}
            >
              استبدال الآن
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            الحد الأدنى للاسترداد: {settings.minPointsForRedeem.toLocaleString()} نقطة
          </p>
        </div>
      </CardContent>
      <CardFooter className="flex items-center justify-between">
        <div className="text-xs text-muted-foreground">
          آخر نشاط: {profile.lastActivityAt || "لا يوجد"}
        </div>
        <div className="flex gap-2">
          {profile.availablePoints >= settings.minPointsForRedeem && (
            <Button size="sm" onClick={() => setRedeemDialog(true)}>
              استبدال نقاط
            </Button>
          )}
          <Button size="sm" variant="outline" asChild>
            <a href="/loyalty">إدارة البرنامج</a>
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

export default LoyaltyCard;
