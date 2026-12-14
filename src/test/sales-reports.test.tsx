import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { formatNumber } from "@/lib/arabic";
import { Route } from "@/routes/sales/reports";

const fixture = vi.hoisted(() => ({
  products: [],
  categoryName: () => "",
  failSecondPage: false,
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/hooks/use-inventory", () => ({ useInventory: () => fixture }));
vi.mock("@/lib/use-auth", () => ({ useAuth: () => ({ session: null }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        gte: () => query,
        lte: () => query,
        limit: () => query,
        order: () => query,
        abortSignal: () => query,
        then: (resolve: (result: { data: unknown[] }) => unknown) =>
          Promise.resolve(resolve({ data: [] })),
        range: async (from: number) => {
          if (table !== "sales_invoices") throw new Error("unexpected table");
          if (from && fixture.failSecondPage) {
            return { data: null, count: null, error: new Error("تعذّر تحميل الصفحة التالية") };
          }
          return {
            data: [
              {
                id: "invoice-" + from,
                invoice_date: "2026-12-13",
                discount_yer: 0,
                tax_yer: 0,
                total_yer: from ? 250 : 100,
                sales_items: [{ quantity: 1, unit_price_yer: from ? 250 : 100 }],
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
});

it("shows totals from every page even when the API returns less than the requested range", async () => {
  render(<Page />);
  const net = await screen.findByRole("row", { name: /صافي المبيعات/ });
  expect(within(net).getByText(formatNumber(350))).toBeInTheDocument();
  const invoices = screen.getByRole("row", { name: /إجمالي الفواتير/ });
  expect(within(invoices).getByText(formatNumber(2))).toBeInTheDocument();
});

it("does not present a partial financial report as complete when a page fails", async () => {
  fixture.failSecondPage = true;
  render(<Page />);
  expect(await screen.findByRole("alert")).toHaveTextContent("تعذّر تحميل الصفحة التالية");
  expect(screen.queryByRole("row", { name: /صافي المبيعات/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "طباعة" })).toBeDisabled();
});
