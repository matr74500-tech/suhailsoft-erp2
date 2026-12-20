/**
 * loyalty.ts
 * مكتبة نظام الولاء والمكافآت للعملاء.
 *
 * المنطق:
 * - يكسب العميل نقاطاً بناءً على المبلغ المنفق في الفواتير المعتمدة.
 * - يتم تصنيف العملاء إلى مستويات (Tiers) بناءً على إجمالي النقاط.
 * - يمكن للعميل استبدال نقاطه بمكافآت (خصم على الفاتورة، منتج مجاني، إلخ).
 * - 모든 العمليات منطق تطبيقي ويمكن ربطها بجداول قاعدة البيانات لاحقاً.
 */

export type LoyaltyTier = "bronze" | "silver" | "gold" | "diamond";

export type LoyaltySettings = {
  /** نقاط لكل ريال واحد يتم إنفاقه */
  pointsPerYer: number;
  /** الحد الأدنى للنقاط للاسترداد */
  minPointsForRedeem: number;
  /** قيمة النقطة الواحدة بالريال عند الاسترداد */
  yerValuePerPoint: number;
  /** نقاط الحد الأدنى لكل مستوى */
  tierThresholds: Record<LoyaltyTier, number>;
  /** نسبة الخصم القصوى المسموحة من النقاط لكل فاتورة */
  maxDiscountPercentFromPoints: number;
};

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  pointsPerYer: 1, // نقطة واحدة لكل ريال
  minPointsForRedeem: 100, // الحد الأدنى للاسترداد 100 نقطة
  yerValuePerPoint: 0.1, // كل نقطة تساوي 0.1 ريال
  tierThresholds: {
    bronze: 0,
    silver: 500,
    gold: 2000,
    diamond: 5000,
  },
  maxDiscountPercentFromPoints: 20, // 최대 20% من قيمة الفاتورة يمكن دفعها بالنقاط
};

export type LoyaltyTierInfo = {
  tier: LoyaltyTier;
  label: string;
  color: string;
  threshold: number;
  benefits: string[];
};

export const LOYALTY_TIERS: Record<LoyaltyTier, LoyaltyTierInfo> = {
  bronze: {
    tier: "bronze",
    label: "برونزي",
    color: "text-brown-600 dark:text-brown-400",
    threshold: 0,
    benefits: ["كسب نقاط على كل عملية شراء", "عروض مشتركة"],
  },
  silver: {
    tier: "silver",
    label: "فضي",
    color: "text-gray-500 dark:text-gray-400",
    threshold: 500,
    benefits: ["كسب نقاط على كل عملية شراء", "خصم 5% على الفاتورة التالية", "عروض حصرية"],
  },
  gold: {
    tier: "gold",
    label: "ذهبي",
    color: "text-amber-500 dark:text-amber-400",
    threshold: 2000,
    benefits: [
      "كسب نقاط مضاعفة (1.5×)",
      "خصم 10% على الفاتورة التالية",
      "توصيل مجاني",
      "عروض حصرية",
    ],
  },
  diamond: {
    tier: "diamond",
    label: "ماسي",
    color: "text-blue-500 dark:text-blue-400",
    threshold: 5000,
    benefits: [
      "كسب نقاط مضاعفة (2×)",
      "خصم 20% على الفاتورة التالية",
      "توصيل مجاني",
      "دعم أولوية",
      "عروض حصرية",
    ],
  },
};

export type CustomerLoyaltyProfile = {
  customerId: string;
  customerName: string;
  phone: string | null;
  totalPoints: number;
  availablePoints: number;
  redeemedPoints: number;
  tier: LoyaltyTier;
  totalSpent: number;
  lastActivityAt: string | null;
};

export type LoyaltyReward = {
  id: string;
  name: string;
  description: string;
  pointsCost: number;
  type: "discount_percent" | "discount_fixed" | "free_product" | "voucher";
  value: number; // نسبة الخصم أو المبلغ أو معرف المنتج
  active: boolean;
};

/**
 * حساب النقاط المكتسبة من مبلغ إنفاق معين.
 */
export function calculatePointsEarned(
  amountYer: number,
  settings: LoyaltySettings = DEFAULT_LOYALTY_SETTINGS,
  tierMultiplier: number = 1,
): number {
  const basePoints = Math.floor(amountYer * settings.pointsPerYer);
  return Math.floor(basePoints * tierMultiplier);
}

/**
 * تحديد مستوى العميل بناءً على إجمالي النقاط.
 */
export function getTierFromPoints(
  totalPoints: number,
  settings: LoyaltySettings = DEFAULT_LOYALTY_SETTINGS,
): LoyaltyTier {
  const thresholds = settings.tierThresholds;
  if (totalPoints >= thresholds.diamond) return "diamond";
  if (totalPoints >= thresholds.gold) return "gold";
  if (totalPoints >= thresholds.silver) return "silver";
  return "bronze";
}

/**
 * الحصول على معلومات المستوى مع المضاعف والفوائد.
 */
export function getTierInfo(tier: LoyaltyTier): LoyaltyTierInfo {
  return LOYALTY_TIERS[tier];
}

/**
 * الحصول على مضاعف النقاط حسب المستوى.
 */
export function getTierMultiplier(tier: LoyaltyTier): number {
  switch (tier) {
    case "bronze":
      return 1;
    case "silver":
      return 1;
    case "gold":
      return 1.5;
    case "diamond":
      return 2;
    default:
      return 1;
  }
}

/**
 * بناء ملف ولاء للعميل من بيانات العملاء والنقاط.
 */
export function buildCustomerLoyaltyProfile({
  customer,
  totalPoints,
  availablePoints,
  redeemedPoints,
  totalSpent,
  lastActivityAt,
}: {
  customer: { id: string; name: string; phone?: string | null };
  totalPoints: number;
  availablePoints: number;
  redeemedPoints: number;
  totalSpent: number;
  lastActivityAt?: string | null;
  settings?: LoyaltySettings;
}): CustomerLoyaltyProfile {
  const tier = getTierFromPoints(totalPoints);
  return {
    customerId: customer.id,
    customerName: customer.name,
    phone: customer.phone ?? null,
    totalPoints,
    availablePoints,
    redeemedPoints,
    tier,
    totalSpent,
    lastActivityAt: lastActivityAt ?? null,
  };
}

/**
 * حساب الحد الأقصى للخصم المسموح بالنقاط على فاتورة معينة.
 */
export function calculateMaxPointsDiscount({
  invoiceTotal,
  availablePoints,
  settings = DEFAULT_LOYALTY_SETTINGS,
}: {
  invoiceTotal: number;
  availablePoints: number;
  settings?: LoyaltySettings;
}): {
  maxPointsUsable: number;
  maxDiscountYer: number;
} {
  const maxDiscountPercent = settings.maxDiscountPercentFromPoints;
  const maxDiscountYerFromPercent = (invoiceTotal * maxDiscountPercent) / 100;
  const maxDiscountYerFromPoints = availablePoints * settings.yerValuePerPoint;
  const maxDiscountYer = Math.min(maxDiscountYerFromPercent, maxDiscountYerFromPoints);
  const maxPointsUsable = Math.floor(maxDiscountYer / settings.yerValuePerPoint);
  return {
    maxPointsUsable: Math.min(maxPointsUsable, availablePoints),
    maxDiscountYer,
  };
}

/**
 * حساب المبلغ النهائي بعد تطبيق نقاط الخصم.
 */
export function applyPointsDiscount({
  invoiceTotal,
  pointsToUse,
  settings = DEFAULT_LOYALTY_SETTINGS,
}: {
  invoiceTotal: number;
  pointsToUse: number;
  settings?: LoyaltySettings;
}): {
  discountYer: number;
  finalTotal: number;
  pointsRemaining: number;
} {
  const discountYer = pointsToUse * settings.yerValuePerPoint;
  const cappedDiscount = Math.min(discountYer, invoiceTotal);
  const finalTotal = Math.max(0, invoiceTotal - cappedDiscount);
  return {
    discountYer: cappedDiscount,
    finalTotal,
    pointsRemaining: pointsToUse, // caller subtracts from available
  };
}

/**
 * مكافآت افتراضية للبرنامج.
 */
export const DEFAULT_LOYALTY_REWARDS: LoyaltyReward[] = [
  {
    id: "discount_5_percent",
    name: "خصم 5%",
    description: "خصم 5% على قيمة الفاتورة",
    pointsCost: 500,
    type: "discount_percent",
    value: 5,
    active: true,
  },
  {
    id: "discount_10_percent",
    name: "خصم 10%",
    description: "خصم 10% على قيمة الفاتورة",
    pointsCost: 1000,
    type: "discount_percent",
    value: 10,
    active: true,
  },
  {
    id: "discount_20_percent",
    name: "خصم 20%",
    description: "خصم 20% على قيمة الفاتورة (لعملاء الماسي فقط)",
    pointsCost: 2000,
    type: "discount_percent",
    value: 20,
    active: true,
  },
  {
    id: "voucher_10_yer",
    name: "قسيمة شراء 10 ريال",
    description: "قسيمة شراء بقيمة 10 ريال",
    pointsCost: 100,
    type: "voucher",
    value: 10,
    active: true,
  },
  {
    id: "voucher_25_yer",
    name: "قسيمة شراء 25 ريال",
    description: "قسيمة شراء بقيمة 25 ريال",
    pointsCost: 250,
    type: "voucher",
    value: 25,
    active: true,
  },
];

/**
 * التحقق مما إذا كان العميل مؤهلاً لاسترداد مكافأة معينة.
 */
export function canRedeemReward({
  availablePoints,
  reward,
  tier,
}: {
  availablePoints: number;
  reward: LoyaltyReward;
  tier: LoyaltyTier;
}): { eligible: boolean; reason?: string } {
  if (!reward.active) {
    return { eligible: false, reason: "المكافأة غير متاحة حالياً" };
  }
  if (availablePoints < reward.pointsCost) {
    return { eligible: false, reason: "نقاط غير كافية" };
  }
  return { eligible: true };
}
