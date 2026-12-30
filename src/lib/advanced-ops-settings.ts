import { useCallback, useEffect, useState } from "react";

export type AdvancedOpsKey =
  | "aiDemandForecast"
  | "loyaltyRewardsProgram"
  | "autoWhatsAppAlerts"
  | "branchProfitabilityAnalysis";

export type AdvancedOpsSettings = Record<AdvancedOpsKey, boolean>;

export const DEFAULT_ADVANCED_OPS_SETTINGS: AdvancedOpsSettings = {
  aiDemandForecast: true,
  loyaltyRewardsProgram: true,
  autoWhatsAppAlerts: true,
  branchProfitabilityAnalysis: true,
};

export const ADVANCED_OPS_CATALOG: Array<{
  key: AdvancedOpsKey;
  title: string;
  description: string;
  targetPath: string;
  targetLabel: string;
}> = [
  {
    key: "aiDemandForecast",
    title: "التنبؤ الذكي بالطلب وإعادة الطلب",
    description:
      "تحليل استهلاك الأصناف والتنبؤ بمواعيد وكميات إعادة الطلب بناءً على البيانات السابقة.",
    targetPath: "/reorders",
    targetLabel: "فتح شاشة إعادة الطلب",
  },
  {
    key: "loyaltyRewardsProgram",
    title: "برنامج نقاط الولاء والمكافآت للعملاء",
    description: "احتساب نقاط الولاء تلقائياً لكل عملية بيع واستبدالها بخصومات للعملاء المميزين.",
    targetPath: "/loyalty",
    targetLabel: "فتح برنامج الولاء",
  },
  {
    key: "autoWhatsAppAlerts",
    title: "التنبيهات التلقائية عبر واتساب",
    description: "إرسال ملخصات الفواتير وعروض الأسعار والديون مباشرة للعملاء عبر واتساب بنقرة زر.",
    targetPath: "/sales/quotations",
    targetLabel: "فتح العروض والفواتير",
  },
  {
    key: "branchProfitabilityAnalysis",
    title: "تحليل ربحية الفروع ومراكز التكلفة",
    description: "عرض صافي أرباح ومصاريف كل فرع ومستودع بدقة في تقارير الأداء المالي.",
    targetPath: "/reports",
    targetLabel: "فتح التقارير المالية",
  },
];

const STORAGE_PREFIX = "erp.advanced-ops.v1.";
export const ADVANCED_OPS_CHANGED_EVENT = "erp:advanced-ops-changed";

function storageKey(userId?: string | null): string {
  return `${STORAGE_PREFIX}${userId?.trim() || "default"}`;
}

export function loadAdvancedOpsSettings(userId?: string | null): AdvancedOpsSettings {
  if (typeof window === "undefined") return { ...DEFAULT_ADVANCED_OPS_SETTINGS };
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { ...DEFAULT_ADVANCED_OPS_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AdvancedOpsSettings>;
    return { ...DEFAULT_ADVANCED_OPS_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_ADVANCED_OPS_SETTINGS };
  }
}

export function saveAdvancedOpsSettings(
  userId: string | null | undefined,
  patch: Partial<AdvancedOpsSettings>,
): AdvancedOpsSettings {
  const current = loadAdvancedOpsSettings(userId);
  const next: AdvancedOpsSettings = { ...current, ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
      window.dispatchEvent(new Event(ADVANCED_OPS_CHANGED_EVENT));
    } catch {
      // ignore
    }
  }
  return next;
}

export function useAdvancedOpsSettings(userId?: string | null) {
  const [settings, setSettings] = useState<AdvancedOpsSettings>(() =>
    loadAdvancedOpsSettings(userId),
  );

  useEffect(() => {
    setSettings(loadAdvancedOpsSettings(userId));
    const sync = () => setSettings(loadAdvancedOpsSettings(userId));
    window.addEventListener(ADVANCED_OPS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ADVANCED_OPS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const setFeature = useCallback(
    (key: AdvancedOpsKey, enabled: boolean) => {
      const next = saveAdvancedOpsSettings(userId, { [key]: enabled });
      setSettings(next);
    },
    [userId],
  );

  const setAll = useCallback(
    (enabled: boolean) => {
      const nextPatch: Partial<AdvancedOpsSettings> = {};
      for (const item of ADVANCED_OPS_CATALOG) {
        nextPatch[item.key] = enabled;
      }
      const next = saveAdvancedOpsSettings(userId, nextPatch);
      setSettings(next);
    },
    [userId],
  );

  return { settings, setFeature, setAll };
}
