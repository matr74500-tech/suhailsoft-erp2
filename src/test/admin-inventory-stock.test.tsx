import { render, screen, within, cleanup, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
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
  render(<Page />);
  const rice = await screen.findByRole("row", { name: /أرز/ }, { timeout: 5000 });
  expect(within(rice).getByText("3")).toBeInTheDocument();
  const sugar = screen.getByRole("row", { name: /سكر/ });
  expect(within(sugar).getByText("0")).toBeInTheDocument();
  expect(screen.getByText("صفر مخزون: 1")).toBeInTheDocument();
  expect(screen.getByText("مخزون منخفض: 1")).toBeInTheDocument();
});

it("hides quantities and stock indicators without field permission", async () => {
  fixture.canSeeQuantity = false;
  render(<Page />);
  const rice = await screen.findByRole("row", { name: /أرز/ }, { timeout: 5000 });
  expect(within(rice).queryByText("3")).not.toBeInTheDocument();
  expect(screen.queryByText(/صفر مخزون:/)).not.toBeInTheDocument();
  expect(screen.queryByText(/مخزون منخفض:/)).not.toBeInTheDocument();
});

it("waits for stock data before showing quantities or allowing export", async () => {
  fixture.inventoryLoading = true;
  render(<Page />);
  expect(screen.getByRole("button", { name: /تصدير CSV/ })).toBeDisabled();
  expect(screen.queryByText("أرز")).not.toBeInTheDocument();
  expect(screen.queryByText(/صفر مخزون:/)).not.toBeInTheDocument();
  await act(async () => {
    await Promise.resolve();
  });
  fixture.inventoryLoading = false;
});

it("does not offer CSV export without export permission", async () => {
  fixture.canExport = false;
  render(<Page />);
  await screen.findByText("أرز");
  expect(screen.queryByRole("button", { name: /تصدير/ })).not.toBeInTheDocument();
});
