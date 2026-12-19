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

/** Classify each existing page by its function; paths and permissions remain unchanged. */
export function sectionForPath(path: string): SectionId {
  if (path === "/") return "home";
  if (path === "/dashboard") return "home";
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
  if (path.startsWith("/accounting/")) return "accounting";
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
