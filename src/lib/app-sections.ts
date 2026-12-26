export const SECTIONS = [
  { id: "home", label: "الرئيسية", icon: "LayoutDashboard" },
  { id: "sales", label: "المبيعات والعملاء", icon: "ShoppingCart" },
  { id: "purchases", label: "المشتريات والموردون", icon: "Truck" },
  { id: "inventory", label: "المخزون والمستودعات", icon: "Boxes" },
  { id: "finance", label: "الصندوق والمالية", icon: "Wallet" },
  { id: "accounting", label: "المحاسبة", icon: "Scale" },
  { id: "reports", label: "التقارير", icon: "ChartNoAxesCombined" },
  { id: "settings", label: "الإعدادات والإدارة", icon: "Settings" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

export type ModuleSectionId = Exclude<SectionId, "home">;

export const SECTION_DETAILS: Record<
  ModuleSectionId,
  {
    description: string;
    tone: string;
    iconTone: string;
    borderTone: string;
    primaryPath: string;
    primaryLabel: string;
  }
> = {
  sales: {
    description:
      "نقاط البيع، البيع السريع، الفواتير، عروض الأسعار، طلبات البيع، العملاء والمناديب.",
    tone: "bg-secondary text-primary",
    iconTone: "text-primary",
    borderTone: "hover:border-primary/45",
    primaryPath: "/sales/pos",
    primaryLabel: "نقطة البيع",
  },
  purchases: {
    description: "فواتير المشتريات، أوامر الشراء، الموردون، طلبات التوريد ومرتجعات المشتريات.",
    tone: "bg-warning-soft text-warning-foreground",
    iconTone: "text-warning-foreground",
    borderTone: "hover:border-warning/50",
    primaryPath: "/purchases",
    primaryLabel: "فاتورة مشتريات",
  },
  inventory: {
    description: "الأصناف والأرصدة، الجرد، التحويلات المخزنية، حركة الأصناف، الأسعار والملصقات.",
    tone: "bg-info-soft text-info",
    iconTone: "text-info",
    borderTone: "hover:border-info/50",
    primaryPath: "/inventory",
    primaryLabel: "الأصناف والمخزون",
  },
  finance: {
    description: "الصندوق والإقفال اليومي، المصروفات العامة، كشوفات الحسابات والمحافظ الإلكترونية.",
    tone: "bg-success-soft text-success",
    iconTone: "text-success",
    borderTone: "hover:border-success/50",
    primaryPath: "/cash",
    primaryLabel: "الصندوق والإقفال",
  },
  accounting: {
    description: "دليل الحسابات، القيود، دفتر الأستاذ، ميزان المراجعة، القوائم المالية والضرائب.",
    tone: "bg-success-soft text-success",
    iconTone: "text-success",
    borderTone: "hover:border-success/50",
    primaryPath: "/accounting/dashboard",
    primaryLabel: "لوحة تحكم المحاسبة",
  },
  reports: {
    description: "تقارير المبيعات والمخزون، مراجعة الفواتير والسندات، الإشعارات والتنبيهات.",
    tone: "bg-secondary text-primary",
    iconTone: "text-primary",
    borderTone: "hover:border-primary/45",
    primaryPath: "/reports",
    primaryLabel: "التقارير",
  },
  settings: {
    description: "إعدادات المنشأة، البيع والطباعة، الفروع، المستخدمون والصلاحيات والنسخ الاحتياطي.",
    tone: "bg-muted text-foreground",
    iconTone: "text-muted-foreground",
    borderTone: "hover:border-primary/40",
    primaryPath: "/settings",
    primaryLabel: "الإعدادات العامة",
  },
};

export function isModuleSectionId(value: string): value is ModuleSectionId {
  return value in SECTION_DETAILS;
}

export function sectionHubPath(sectionId: SectionId): string {
  return sectionId === "home" ? "/" : `/sections/${sectionId}`;
}

/** Classify each existing page by its function; paths and permissions remain unchanged. */
export function sectionForPath(path: string): SectionId {
  if (path === "/") return "home";
  if (path === "/dashboard") return "home";
  if (path.startsWith("/sections/")) {
    const candidate = path.split("/")[2] ?? "";
    if (isModuleSectionId(candidate)) return candidate;
  }
  if (path === "/sales_settings") return "settings";
  if (["/sales/reports", "/reports", "/documents_review", "/notifications"].includes(path))
    return "reports";
  if (path.startsWith("/sales") || path === "/customers" || path === "/sales_reps") return "sales";
  if (["/purchases", "/purchase_orders", "/suppliers", "/returns", "/reorders"].includes(path))
    return "purchases";
  if (
    [
      "/inventory",
      "/stocktake",
      "/transfers",
      "/movements",
      "/prices",
      "/alerts",
      "/labels",
      "/catalog",
    ].includes(path)
  )
    return "inventory";
  if (["/cash", "/expenses", "/wallets", "/account_statements"].includes(path)) return "finance";
  if (path === "/accounting" || path.startsWith("/accounting/")) return "accounting";
  if (path === "/assistant") return "settings";
  return "settings";
}

const ACCOUNTING_GROUPS: [string, string[]][] = [
  [
    "القيود والحسابات",
    ["/accounting/journal-entry", "/accounting/recurring-journals", "/accounting/accounts"],
  ],
  [
    "التقارير المالية",
    [
      "/accounting/dashboard",
      "/accounting/trial-balance",
      "/accounting/general-ledger",
      "/accounting/balance-sheet",
      "/accounting/income-statement",
      "/accounting/cash-flow",
    ],
  ],
  [
    "الذمم والضرائب",
    [
      "/accounting/aging",
      "/accounting/customer-statement",
      "/accounting/vat-return",
      "/accounting/tax-codes",
      "/accounting/vat-report",
    ],
  ],
  [
    "الموازنات والمشاريع",
    [
      "/accounting/budgets",
      "/accounting/budget-vs-actual",
      "/accounting/cost-centers",
      "/accounting/projects",
    ],
  ],
  ["البنك والأصول", ["/accounting/bank-reconciliation", "/accounting/fixed-assets"]],
  [
    "الإغلاق والتدقيق",
    [
      "/accounting/audit-log",
      "/accounting/period-locks",
      "/accounting/exchange-rates",
      "/accounting/fx-revaluation",
      "/accounting/reconciliation",
    ],
  ],
];
export function accountingSubgroup(path: string): string {
  return ACCOUNTING_GROUPS.find(([, paths]) => paths.includes(path))?.[0] ?? "أخرى";
}
export function accountingSubgroupOrder(path: string): number {
  const index = ACCOUNTING_GROUPS.findIndex(([, paths]) => paths.includes(path));
  return index < 0 ? ACCOUNTING_GROUPS.length : index;
}
