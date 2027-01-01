import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { formatNumber } from "@/lib/arabic";
import { Route } from "@/routes/sales/reports";

const fixture = vi.hoisted(() => ({
  products: [],
  categoryName: () => "",
  failSecondPage: false,
  failItemPage: false,
  includeTax: false,
  includeReturn: false,
  zeroLine: false,
  mixedWarehouse: false,
  lineUsesHeader: false,
  invoiceFilters: [] as [string, string][],
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/hooks/use-inventory", () => ({ useInventory: () => fixture }));
vi.mock("@/lib/use-auth", () => ({ useAuth: () => ({ session: null }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      let selectedIds: string[] = [];
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (table === "sales_invoices") fixture.invoiceFilters.push([column, value]);
          return query;
        },
        gte: () => query,
        lte: () => query,
        in: (_column: string, ids: string[]) => {
          selectedIds = ids;
          return query;
        },
        limit: () => query,
        order: () => query,
        abortSignal: () => query,
        then: (resolve: (result: { data: unknown[] }) => unknown) =>
          Promise.resolve(
            resolve({
              data:
                table === "warehouses"
                  ? [
                      { id: "w1", name: "الرئيسي" },
                      { id: "w2", name: "الفرعي" },
                    ]
                  : [],
            }),
          ),
        range: async (from: number) => {
          if (table === "sales_items") {
            if (from && fixture.failItemPage) {
              return { data: null, count: null, error: new Error("تعذّر تحميل أصناف التقرير") };
            }
            const items = [
              {
                id: "item-1",
                invoice_id: "invoice-0",
                warehouse_id: fixture.lineUsesHeader ? null : "w1",
                quantity: 1,
                unit_price_yer: 100,
                total_yer: fixture.zeroLine ? 0 : 100,
                line_tax_yer: fixture.includeTax ? 5 : 0,
              },
              {
                id: "item-2",
                invoice_id: "invoice-1",
                warehouse_id: "w2",
                quantity: 1,
                unit_price_yer: 250,
                total_yer: 250,
                line_tax_yer: fixture.includeTax ? 25 : 0,
              },
            ];
            if (fixture.mixedWarehouse)
              items.push({
                id: "item-3",
                invoice_id: "invoice-0",
                warehouse_id: "w2",
                quantity: 1,
                unit_price_yer: 30,
                total_yer: 30,
                line_tax_yer: 0,
              });
            const filtered = items.filter((item) => selectedIds.includes(item.invoice_id));
            return { data: filtered.slice(from, from + 1), count: filtered.length, error: null };
          }
          if (table === "sales_returns") {
            const returns = fixture.includeReturn
              ? [
                  {
                    id: "return-0",
                    invoice_id: "invoice-0",
                    warehouse_id: "w1",
                    customer_id: null,
                    document_date: "2026-12-13",
                    total_yer: 100,
                  },
                ]
              : [];
            return { data: returns, count: returns.length, error: null };
          }
          if (table !== "sales_invoices") throw new Error("unexpected table");
          if (from && fixture.failSecondPage) {
            return { data: null, count: null, error: new Error("تعذّر تحميل الصفحة التالية") };
          }
          return {
            data: [
              {
                id: "invoice-" + from,
                number: 10 + from,
                invoice_date: "2026-12-13",
                warehouse_id: from ? "w2" : "w1",
                customer_name: "عميل",
                subtotal_yer: from ? 250 : 100,
                discount_yer: 0,
                tax_yer: fixture.includeTax && !from ? 10 : 0,
                total_yer: from ? 250 : fixture.zeroLine ? 0 : 100,
              },
            ],
            count: 2,
            error: null,
          };
        },
      };
      return query;
    },
  },
}));

const Page = Route.options.component!;
beforeEach(() => {
  fixture.failSecondPage = false;
  fixture.failItemPage = false;
  fixture.includeTax = false;
  fixture.includeReturn = false;
  fixture.zeroLine = false;
  fixture.mixedWarehouse = false;
  fixture.lineUsesHeader = false;
  fixture.invoiceFilters = [];
});

it("includes header and line taxes from every item page exactly once", async () => {
  fixture.includeTax = true;
  render(<Page />);
  const tax = await screen.findByRole("row", { name: /إجمالي الضريبة/ });
  expect(within(tax).getByText(formatNumber(40))).toBeInTheDocument();
});

it("keeps a fully discounted line at zero in sales totals", async () => {
  fixture.zeroLine = true;
  render(<Page />);
  const sales = await screen.findByRole("row", { name: /إجمالي المبيعات/ });
  expect(within(sales).getByText(formatNumber(250))).toBeInTheDocument();
});

it("shows each invoice's combined tax in the invoice report", async () => {
  fixture.includeTax = true;
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  render(<Page />);
  await screen.findByRole("row", { name: /إجمالي الضريبة/ });
  fireEvent.keyDown(screen.getAllByRole("combobox")[0]!, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "قائمة الفواتير" }));
  const first = await screen.findByText("#$10");
  const row = first.closest("tr");
  expect(row).not.toBeNull();
  expect(within(row!).getByText(formatNumber(15))).toBeInTheDocument();
  const second = screen.getByText("#$11").closest("tr");
  expect(second).not.toBeNull();
  expect(within(second!).getByText(formatNumber(25))).toBeInTheDocument();
});

it("groups each item by its warehouse and counts a mixed invoice in each warehouse", async () => {
  fixture.mixedWarehouse = true;
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  render(<Page />);
  await screen.findByRole("row", { name: /صافي المبيعات/ });
  fireEvent.keyDown(screen.getAllByRole("combobox")[0]!, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "مبيعات حسب المستودع" }));
  const secondary = await screen.findByRole("row", { name: /الفرعي/ });
  expect(within(secondary).getByText(formatNumber(280))).toBeInTheDocument();
  expect(within(secondary).getAllByText("2")).toHaveLength(2);
  const primary = screen.getByRole("row", { name: /الرئيسي/ });
  expect(within(primary).getByText(formatNumber(100))).toBeInTheDocument();
  expect(screen.getByText("مستودع رأس الفاتورة")).toBeInTheDocument();
  expect(screen.getByText(/الإجمالي يحتسب الفاتورة مرة واحدة/)).toBeInTheDocument();
});

it("filters by the line warehouse across invoice headers and prints only allocatable totals", async () => {
  fixture.mixedWarehouse = true;
  fixture.includeTax = true;
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  render(<Page />);
  await screen.findByRole("row", { name: /صافي المبيعات/ });
  fireEvent.keyDown(screen.getAllByRole("combobox")[0]!, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "مبيعات حسب المستودع" }));
  await screen.findByRole("row", { name: /الرئيسي/ });
  fireEvent.keyDown(screen.getByRole("combobox", { name: "مستودع بند البيع" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "الفرعي" }));
  const row = await screen.findByRole("row", { name: /الفرعي/ });
  expect(within(row).getByText(formatNumber(280))).toBeInTheDocument();
  expect(within(row).getAllByText("2")).toHaveLength(2);
  expect(screen.queryByRole("row", { name: /الرئيسي/ })).not.toBeInTheDocument();
  expect(screen.getByText(/لا تُعرض خصومات وضرائب وصافي رؤوس/)).toBeInTheDocument();
  expect(screen.queryByText("صافي المبيعات")).not.toBeInTheDocument();
  expect(fixture.invoiceFilters).not.toContainEqual(["warehouse_id", "w2"]);
  const write = vi.fn();
  const open = vi
    .spyOn(window, "open")
    .mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
  try {
    fireEvent.click(screen.getByRole("button", { name: "طباعة" }));
    const printed = write.mock.calls[0]![0] as string;
    expect(printed).toContain("مستودع البند: الفرعي");
    expect(printed).toContain("لا تُعرض خصومات وضرائب وصافي رؤوس الفواتير");
    expect(printed).not.toContain("<b>صافي:</b>");
  } finally {
    open.mockRestore();
  }
});

it("uses the invoice warehouse for legacy lines with no line warehouse", async () => {
  fixture.lineUsesHeader = true;
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  render(<Page />);
  await screen.findByRole("row", { name: /صافي المبيعات/ });
  fireEvent.keyDown(screen.getAllByRole("combobox")[0]!, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "مبيعات حسب المستودع" }));
  await screen.findByRole("row", { name: /الرئيسي/ });
  fireEvent.keyDown(screen.getByRole("combobox", { name: "مستودع بند البيع" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "الرئيسي" }));
  const row = await screen.findByRole("row", { name: /الرئيسي/ });
  expect(within(row).getByText(formatNumber(100))).toBeInTheDocument();
  expect(screen.queryByRole("row", { name: /الفرعي/ })).not.toBeInTheDocument();
});

it("keeps the invoice-header filter on the server for other reports", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  render(<Page />);
  await screen.findByRole("row", { name: /صافي المبيعات/ });
  fireEvent.keyDown(screen.getByRole("combobox", { name: "مستودع رأس الفاتورة" }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: "الرئيسي" }));
  await waitFor(() => expect(fixture.invoiceFilters).toContainEqual(["warehouse_id", "w1"]));
  expect(screen.queryByRole("combobox", { name: "مستودع بند البيع" })).not.toBeInTheDocument();
});

it("rejects a report if any item page is unavailable", async () => {
  fixture.failItemPage = true;
  render(<Page />);
  expect(await screen.findByRole("alert")).toHaveTextContent("تعذّر تحميل أصناف التقرير");
  expect(screen.queryByRole("row", { name: /صافي المبيعات/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "طباعة" })).toBeDisabled();
});

it("shows totals from every page even when the API returns less than the requested range", async () => {
  render(<Page />);
  const net = await screen.findByRole("row", { name: /صافي المبيعات/ });
  expect(within(net).getByText(formatNumber(350))).toBeInTheDocument();
  const invoices = screen.getByRole("row", { name: /إجمالي الفواتير/ });
  expect(within(invoices).getByText(formatNumber(2))).toBeInTheDocument();
});

it("deducts posted sales returns from net sales in the summary report", async () => {
  fixture.includeReturn = true;
  render(<Page />);
  const returnsRow = await screen.findByRole("row", { name: /إجمالي المرتجعات/ });
  expect(within(returnsRow).getByText(formatNumber(100))).toBeInTheDocument();
  const netRow = screen.getByRole("row", { name: /صافي المبيعات/ });
  expect(within(netRow).getByText(formatNumber(250))).toBeInTheDocument();
});

it("does not present a partial financial report as complete when a page fails", async () => {
  fixture.failSecondPage = true;
  render(<Page />);
  expect(await screen.findByRole("alert")).toHaveTextContent("تعذّر تحميل الصفحة التالية");
  expect(screen.queryByRole("row", { name: /صافي المبيعات/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "طباعة" })).toBeDisabled();
});
