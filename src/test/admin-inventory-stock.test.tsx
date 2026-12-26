import { render, screen, within, cleanup, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { LanguageContext } from "@/lib/i18n";
import { Route } from "@/routes/admin/inventory";

const fixture = vi.hoisted(() => ({
  canSeeQuantity: true,
  canExport: true,
  inventoryLoading: false,
  products: [
    { id: "one", name: "أرز", code: "A1", price: 20, cost: 10, reorder_level: 4, attributes: {} },
    {
      id: "two",
      name: "سكر",
      code: "A2",
      price: 20,
      cost: 10,
      reorder_level: 4,
      attributes: { stock: 999 },
    },
  ],
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "test" } },
    canAction: (action: string) => action === "inventory.export" && fixture.canExport,
    canField: () => fixture.canSeeQuantity,
  }),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    loading: fixture.inventoryLoading,
    qty: (id: string) => (id === "one" ? 3 : 0),
  }),
}));
vi.mock("@/lib/visible-products", () => ({
  loadVisibleProducts: async () => ({ data: fixture.products, error: null }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ order: async () => ({ data: [], error: null }) }),
    }),
  },
}));

const Page = Route.options.component!;

const ar: Record<string, string> = {
  inventoryManagement: "إدارة بيانات المخزون",
  allLabel: "الكل",
  missingLabel: "ناقصة",
  zeroStockLabel: "صفر مخزون",
  lowStockLabel: "مخزون منخفض",
  exportCSV: "تصدير CSV",
  searchPlaceholder: "بحث بالاسم، الكود، الباركود...",
  category: "الفئة",
  warehouse: "المستودع",
  missingOnly: "ناقصة فقط",
  product: "الصنف",
  code: "الكود",
  barcode: "الباركود",
  price: "السعر",
  cost: "التكلفة",
  stock: "المخزون",
  missing: "ناقصة",
  actions: "إجراءات",
  cancel: "إلغاء",
  choose: "اختر",
  save: "حفظ",
  edit: "تعديل",
  delete: "حذف",
};
const ctxValue = {
  language: "ar" as const,
  setLanguage: () => {},
  dir: "rtl" as const,
  toggleLanguage: () => {},
  t: (k: string) => ar[k] ?? k,
};
beforeEach(() => {
  fixture.canSeeQuantity = true;
  fixture.canExport = true;
  fixture.inventoryLoading = false;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it("shows real stock quantities and totals instead of product attributes", async () => {
  render(
    <LanguageContext.Provider value={ctxValue}>
      <Page />
    </LanguageContext.Provider>,
  );
  const rice = await screen.findByRole("row", { name: /أرز/ }, { timeout: 10000 });
  expect(within(rice).getByText("3")).toBeInTheDocument();
  const sugar = screen.getByRole("row", { name: /سكر/ });
  expect(within(sugar).getByText("0")).toBeInTheDocument();
  expect(screen.getByText("صفر مخزون: 1")).toBeInTheDocument();
  expect(screen.getByText("مخزون منخفض: 1")).toBeInTheDocument();
}, 15000);

it("hides quantities and stock indicators without field permission", async () => {
  fixture.canSeeQuantity = false;
  render(
    <LanguageContext.Provider value={ctxValue}>
      <Page />
    </LanguageContext.Provider>,
  );
  const rice = await screen.findByRole("row", { name: /أرز/ }, { timeout: 10000 });
  expect(within(rice).queryByText("3")).not.toBeInTheDocument();
  expect(screen.queryByText(/صفر مخزون:/)).not.toBeInTheDocument();
  expect(screen.queryByText(/مخزون منخفض:/)).not.toBeInTheDocument();
}, 15000);

it("waits for stock data before showing quantities or allowing export", async () => {
  fixture.inventoryLoading = true;
  render(
    <LanguageContext.Provider value={ctxValue}>
      <Page />
    </LanguageContext.Provider>,
  );
  expect(screen.getByRole("button", { name: /تصدير CSV/ })).toBeDisabled();
  expect(screen.queryByText("أرز")).not.toBeInTheDocument();
  expect(screen.queryByText(/صفر مخزون:/)).not.toBeInTheDocument();
  await act(async () => {
    await Promise.resolve();
  });
  fixture.inventoryLoading = false;
}, 15000);

it("does not offer CSV export without export permission", async () => {
  fixture.canExport = false;
  render(
    <LanguageContext.Provider value={ctxValue}>
      <Page />
    </LanguageContext.Provider>,
  );
  await screen.findByText("أرز", {}, { timeout: 10000 });
  expect(screen.queryByRole("button", { name: /تصدير/ })).not.toBeInTheDocument();
}, 15000);
