import { useCallback, useEffect, useState } from "react";

export type OptionalFeatureKey =
  | "smartTransferBalancer"
  | "purchasePriceAlerts"
  | "priceChangeLabelQueue"
  | "whatsappQuickTemplates"
  | "customDashboardKpis"
  | "offlineConflictAssistant";

export type OptionalFeaturesState = Record<OptionalFeatureKey, boolean>;

export const DEFAULT_OPTIONAL_FEATURES: OptionalFeaturesState = {
  smartTransferBalancer: false,
  purchasePriceAlerts: false,
  priceChangeLabelQueue: false,
  whatsappQuickTemplates: false,
  customDashboardKpis: false,
  offlineConflictAssistant: false,
};

export type OptionalFeatureMeta = {
  key: OptionalFeatureKey;
  title: string;
  description: string;
  targetLabel: string;
  targetPath: string;
};

export const OPTIONAL_FEATURES_CATALOG: readonly OptionalFeatureMeta[] = [
  {
    key: "smartTransferBalancer",
    title: "موازن التحويل الذكي بين المخازن",
    description:
      "يرصد الأصناف الفائضة في مستودع والناقصة في مستودع آخر ويقترح أوامر تحويل تلقائية لتقليل المشتريات غير الضرورية.",
    targetLabel: "يظهر في شاشة التحويلات",
    targetPath: "/transfers",
  },
  {
    key: "purchasePriceAlerts",
    title: "مقارنة أسعار الشراء وتنبيهات الموردين",
    description:
      "يعرض مقارنة بين أسعار التوريد من الموردين السابقين لكل صنف مع تنبيه فوري عند ارتفاع سعر الشراء.",
    targetLabel: "يظهر في شاشة المشتريات",
    targetPath: "/purchases",
  },
  {
    key: "priceChangeLabelQueue",
    title: "طباعة ملصقات الأسعار عند تغيّر السعر",
    description:
      "يجمع تلقائياً الأصناف التي تغيرت أسعارها عند الحفظ في قائمة جاهزة لطباعة ملصقات الرف دفعة واحدة.",
    targetLabel: "يظهر في تحديث الأسعار والملصقات",
    targetPath: "/labels",
  },
  {
    key: "whatsappQuickTemplates",
    title: "قوالب رسائل واتساب السريعة والقابلة للتخصيص",
    description:
      "يضيف قوالب جاهزة لتذكيرات السداد والعروض ومتابعة الفواتير مع متغيرات تلقائية (الاسم، الرصيد، المتجر).",
    targetLabel: "يظهر في إشعارات واتساب والعملاء",
    targetPath: "/settings/whatsapp-notifications",
  },
  {
    key: "customDashboardKpis",
    title: "لوحة مؤشرات قابلة للتخصيص في الرئيسية",
    description:
      "يتيح لكل مستخدم اختيار وترتيب بطاقات المؤشرات التي تظهر له في الشاشة الرئيسية حسب صلاحياته.",
    targetLabel: "يظهر في الصفحة الرئيسية",
    targetPath: "/",
  },
  {
    key: "offlineConflictAssistant",
    title: "مساعد مراجعة وحل تعارضات العمل دون إنترنت",
    description:
      "يعرض بطاقة مبسطة في الرئيسية عند وجود عمليات معلّقة أو تعارضات مزامنة مع وصول مباشر لحلها.",
    targetLabel: "يظهر في الرئيسية ومركز المزامنة",
    targetPath: "/settings/sync-center",
  },
] as const;

export const OPTIONAL_FEATURES_CHANGED_EVENT = "erp:optional-features-changed";
export const PRICE_CHANGE_QUEUE_CHANGED_EVENT = "erp:price-change-queue-changed";
export const DASHBOARD_KPIS_CHANGED_EVENT = "erp:dashboard-kpis-changed";
export const QUICK_WA_TEMPLATES_CHANGED_EVENT = "erp:quick-wa-templates-changed";

const FEATURES_STORAGE_PREFIX = "erp.optional-features.v1.";
const PRICE_QUEUE_STORAGE_PREFIX = "erp.price-change-queue.v1.";
const DASHBOARD_KPI_STORAGE_PREFIX = "erp.dashboard-kpis.v1.";
const QUICK_WA_STORAGE_PREFIX = "erp.quick-wa-templates.v1.";

function storageKey(prefix: string, userId?: string | null): string {
  return `${prefix}${userId?.trim() || "default"}`;
}

function safeReadJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown, eventName: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(eventName));
  } catch {
    // Ignore storage quota or privacy mode errors gracefully.
  }
}

export function loadOptionalFeatures(userId?: string | null): OptionalFeaturesState {
  const parsed = safeReadJson<Partial<Record<OptionalFeatureKey, unknown>>>(
    storageKey(FEATURES_STORAGE_PREFIX, userId),
  );
  if (!parsed || typeof parsed !== "object") {
    return { ...DEFAULT_OPTIONAL_FEATURES };
  }
  const next = { ...DEFAULT_OPTIONAL_FEATURES };
  for (const item of OPTIONAL_FEATURES_CATALOG) {
    next[item.key] = parsed[item.key] === true;
  }
  return next;
}

export function saveOptionalFeatures(
  userId: string | null | undefined,
  patch: Partial<OptionalFeaturesState>,
): OptionalFeaturesState {
  const current = loadOptionalFeatures(userId);
  const next: OptionalFeaturesState = { ...current, ...patch };
  safeWriteJson(storageKey(FEATURES_STORAGE_PREFIX, userId), next, OPTIONAL_FEATURES_CHANGED_EVENT);
  return next;
}

export function useOptionalFeatures(userId?: string | null) {
  const [features, setFeatures] = useState<OptionalFeaturesState>(() =>
    loadOptionalFeatures(userId),
  );

  useEffect(() => {
    setFeatures(loadOptionalFeatures(userId));
    const sync = () => setFeatures(loadOptionalFeatures(userId));
    window.addEventListener(OPTIONAL_FEATURES_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(OPTIONAL_FEATURES_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const setFeature = useCallback(
    (key: OptionalFeatureKey, enabled: boolean) => {
      const next = saveOptionalFeatures(userId, { [key]: enabled });
      setFeatures(next);
    },
    [userId],
  );

  const setAll = useCallback(
    (enabled: boolean) => {
      const patch: Partial<OptionalFeaturesState> = {};
      for (const item of OPTIONAL_FEATURES_CATALOG) {
        patch[item.key] = enabled;
      }
      const next = saveOptionalFeatures(userId, patch);
      setFeatures(next);
    },
    [userId],
  );

  return { features, setFeature, setAll };
}

export function useOptionalFeature(key: OptionalFeatureKey, userId?: string | null): boolean {
  const { features } = useOptionalFeatures(userId);
  return features[key];
}

export type PriceChangeLabelEntry = {
  productId: string;
  name: string;
  code?: string | null;
  barcode?: string | null;
  tier: string;
  oldPrice: number;
  newPrice: number;
  changedAt: string;
};

export function loadPriceChangeLabelQueue(userId?: string | null): PriceChangeLabelEntry[] {
  const raw = safeReadJson<unknown>(storageKey(PRICE_QUEUE_STORAGE_PREFIX, userId));
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is PriceChangeLabelEntry =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as PriceChangeLabelEntry).productId === "string" &&
      typeof (item as PriceChangeLabelEntry).name === "string",
  );
}

export function savePriceChangeLabelQueue(
  userId: string | null | undefined,
  entries: PriceChangeLabelEntry[],
): PriceChangeLabelEntry[] {
  safeWriteJson(
    storageKey(PRICE_QUEUE_STORAGE_PREFIX, userId),
    entries,
    PRICE_CHANGE_QUEUE_CHANGED_EVENT,
  );
  return entries;
}

export function clearPriceChangeLabelQueue(userId?: string | null): void {
  savePriceChangeLabelQueue(userId, []);
}

export function usePriceChangeLabelQueue(userId?: string | null) {
  const [entries, setEntries] = useState<PriceChangeLabelEntry[]>(() =>
    loadPriceChangeLabelQueue(userId),
  );

  useEffect(() => {
    setEntries(loadPriceChangeLabelQueue(userId));
    const sync = () => setEntries(loadPriceChangeLabelQueue(userId));
    window.addEventListener(PRICE_CHANGE_QUEUE_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PRICE_CHANGE_QUEUE_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const clear = useCallback(() => {
    clearPriceChangeLabelQueue(userId);
    setEntries([]);
  }, [userId]);

  const remove = useCallback(
    (productId: string) => {
      const next = loadPriceChangeLabelQueue(userId).filter((item) => item.productId !== productId);
      savePriceChangeLabelQueue(userId, next);
      setEntries(next);
    },
    [userId],
  );

  return { entries, clear, remove };
}

export type DashboardKpiPreferences = {
  order: string[];
  hidden: string[];
};

export function loadDashboardKpiPreferences(userId?: string | null): DashboardKpiPreferences {
  const raw = safeReadJson<Partial<DashboardKpiPreferences>>(
    storageKey(DASHBOARD_KPI_STORAGE_PREFIX, userId),
  );
  return {
    order: Array.isArray(raw?.order)
      ? raw.order.filter((item): item is string => typeof item === "string")
      : [],
    hidden: Array.isArray(raw?.hidden)
      ? raw.hidden.filter((item): item is string => typeof item === "string")
      : [],
  };
}

export function saveDashboardKpiPreferences(
  userId: string | null | undefined,
  prefs: DashboardKpiPreferences,
): DashboardKpiPreferences {
  safeWriteJson(
    storageKey(DASHBOARD_KPI_STORAGE_PREFIX, userId),
    prefs,
    DASHBOARD_KPIS_CHANGED_EVENT,
  );
  return prefs;
}

export function useDashboardKpiPreferences(userId?: string | null) {
  const [prefs, setPrefs] = useState<DashboardKpiPreferences>(() =>
    loadDashboardKpiPreferences(userId),
  );

  useEffect(() => {
    setPrefs(loadDashboardKpiPreferences(userId));
    const sync = () => setPrefs(loadDashboardKpiPreferences(userId));
    window.addEventListener(DASHBOARD_KPIS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(DASHBOARD_KPIS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const update = useCallback(
    (next: DashboardKpiPreferences) => {
      saveDashboardKpiPreferences(userId, next);
      setPrefs(next);
    },
    [userId],
  );

  const reset = useCallback(() => {
    const empty: DashboardKpiPreferences = { order: [], hidden: [] };
    saveDashboardKpiPreferences(userId, empty);
    setPrefs(empty);
  }, [userId]);

  return { prefs, update, reset };
}

export type QuickWhatsAppTemplate = {
  id: string;
  label: string;
  body: string;
};

export const DEFAULT_QUICK_WA_TEMPLATES: QuickWhatsAppTemplate[] = [
  {
    id: "debt_reminder",
    label: "تذكير بسداد رصيد",
    body: "مرحباً {{customerName}}، نود تذكيركم بأن الرصيد المستحق لحسابكم لدى {{shopName}} هو {{balance}} ر.ي حتى تاريخ {{date}}. شاكرين تعاونكم الدائم.",
  },
  {
    id: "invoice_followup",
    label: "متابعة فاتورة",
    body: "مرحباً {{customerName}}، نتابع معكم الفاتورة رقم {{invoiceNumber}} لدى {{shopName}} بقيمة {{balance}} ر.ي. لأي استفسار نحن في خدمتكم.",
  },
  {
    id: "special_offer",
    label: "عرض وتخفيضات",
    body: "أهلاً {{customerName}}! لدينا عروض مميزة في {{shopName}}: {{offerText}}. يسعدنا تواصلكم وزيارتكم.",
  },
];

export function loadQuickWhatsAppTemplates(userId?: string | null): QuickWhatsAppTemplate[] {
  const raw = safeReadJson<unknown>(storageKey(QUICK_WA_STORAGE_PREFIX, userId));
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_QUICK_WA_TEMPLATES.map((t) => ({ ...t }));
  }
  const valid = raw.filter(
    (item): item is QuickWhatsAppTemplate =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as QuickWhatsAppTemplate).id === "string" &&
      typeof (item as QuickWhatsAppTemplate).label === "string" &&
      typeof (item as QuickWhatsAppTemplate).body === "string",
  );
  return valid.length > 0 ? valid : DEFAULT_QUICK_WA_TEMPLATES.map((t) => ({ ...t }));
}

export function saveQuickWhatsAppTemplates(
  userId: string | null | undefined,
  templates: QuickWhatsAppTemplate[],
): QuickWhatsAppTemplate[] {
  safeWriteJson(
    storageKey(QUICK_WA_STORAGE_PREFIX, userId),
    templates,
    QUICK_WA_TEMPLATES_CHANGED_EVENT,
  );
  return templates;
}

export function useQuickWhatsAppTemplates(userId?: string | null) {
  const [templates, setTemplates] = useState<QuickWhatsAppTemplate[]>(() =>
    loadQuickWhatsAppTemplates(userId),
  );

  useEffect(() => {
    setTemplates(loadQuickWhatsAppTemplates(userId));
    const sync = () => setTemplates(loadQuickWhatsAppTemplates(userId));
    window.addEventListener(QUICK_WA_TEMPLATES_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(QUICK_WA_TEMPLATES_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const save = useCallback(
    (next: QuickWhatsAppTemplate[]) => {
      saveQuickWhatsAppTemplates(userId, next);
      setTemplates(next);
    },
    [userId],
  );

  const reset = useCallback(() => {
    const defaults = DEFAULT_QUICK_WA_TEMPLATES.map((t) => ({ ...t }));
    saveQuickWhatsAppTemplates(userId, defaults);
    setTemplates(defaults);
  }, [userId]);

  return { templates, save, reset };
}
