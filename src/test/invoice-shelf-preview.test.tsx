import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  canShelf: true,
  save: vi.fn(),
  products: [
    {
      id: "p1",
      name: "منتج <خطير>",
      code: "C1",
      unit: "حبة",
      price: 10,
      warehouse_id: "w1",
      shelf: "افتراضي",
    },
  ],
  warehouses: [
    { id: "w1", name: "الرئيسي" },
    { id: "w2", name: "الفرعي" },
  ],
  shelves: [
    { product_id: "p1", warehouse_id: "w1", shelf: "رف أ", quantity: 2 },
    { product_id: "p1", warehouse_id: "w2", shelf: "رف <ب>", quantity: 3 },
  ],
  units: [],
  rates: [{ currency_code: "YER", rate_to_yer: 1 }],
  customers: [],
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/SalesWorkspace", () => ({
  SalesDocumentHeader: ({ actions }: { actions: ReactNode }) => <>{actions}</>,
  SalesTotals: () => null,
}));
vi.mock("@/components/ProductSearch", () => ({
  ProductSearch: ({ onSelect }: { onSelect: (product: { id: string }) => void }) => (
    <button onClick={() => onSelect({ id: "p1" })}>أضف صنف</button>
  ),
}));
vi.mock("@/components/SaleLineWarehouse", () => ({
  SaleLineWarehouse: ({ onChange }: { onChange: (id: string) => void }) => (
    <button onClick={() => onChange("w2")}>اختر الفرعي</button>
  ),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixture.products,
    warehouses: fixture.warehouses,
    shelfStock: fixture.shelves,
    units: fixture.units,
    exchangeRates: fixture.rates,
    qty: () => 10,
  }),
}));
vi.mock("@/hooks/use-sales-customers", () => ({
  useSalesCustomers: () => ({
    customers: fixture.customers,
    offline: false,
    missingOffline: false,
  }),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u1" } },
    canAction: () => true,
    canField: (field: string) => field !== "shelf" || fixture.canShelf,
  }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/sales-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sales-documents")>()),
  saveSaleDraft: fixture.save,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => Promise.resolve({ data: [] }),
      };
      return query;
    },
  },
}));

import { SalesInvoicePage } from "@/routes/sales/invoice";

async function addItem() {
  render(<SalesInvoicePage />);
  fireEvent.click(await screen.findByRole("button", { name: "أضف صنف" }));
  await screen.findByText("رف أ");
}

describe("invoice shelf preview", () => {
  beforeEach(() => {
    fixture.canShelf = true;
    fixture.save.mockReset().mockResolvedValue({ id: "sale-1", number: "42" });
  });
  it("updates the shelf with the line warehouse and escapes it in print", async () => {
    await addItem();
    fireEvent.click(screen.getByRole("button", { name: "اختر الفرعي" }));
    expect(screen.getByText("رف <ب>")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "حفظ مسودة" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "طباعة الفاتورة" })).toBeEnabled(),
    );
    const write = vi.fn();
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
    fireEvent.click(screen.getByRole("button", { name: "طباعة الفاتورة" }));
    const printed = write.mock.calls[0]![0] as string;
    expect(printed).toContain("<th>الرف</th>");
    expect(printed).toContain("<td>الفرعي</td>");
    expect(printed).toContain("رف &lt;ب&gt;");
    expect(printed).toContain("منتج &lt;خطير&gt;");
    open.mockRestore();
  });
  it("omits the shelf column when the user lacks field permission", async () => {
    fixture.canShelf = false;
    render(<SalesInvoicePage />);
    fireEvent.click(await screen.findByRole("button", { name: "أضف صنف" }));
    const table = screen.getByRole("table");
    expect(within(table).queryByText("الرف")).not.toBeInTheDocument();
    expect(within(table).queryByText("رف أ")).not.toBeInTheDocument();
  });
});
