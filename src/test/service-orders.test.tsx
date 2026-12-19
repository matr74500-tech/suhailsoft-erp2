import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuickServiceButton } from "@/components/services/ServiceOrderForm";
import { serviceTotals } from "@/lib/service-orders";

const fake = vi.hoisted(() => ({ save: vi.fn(), allowed: true, fetch: vi.fn() }));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "operator" } },
    username: "المستلم",
    canPage: () => true,
    canAction: () => fake.allowed,
    canField: () => true,
  }),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: [],
    warehouses: [],
    currencies: [],
    exchangeRates: [],
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ order: () => ({ limit: () => ({ abortSignal: fake.fetch }) }) }),
        order: () => ({ abortSignal: fake.fetch }),
      }),
    }),
    rpc: (name: string, payload: unknown) =>
      name === "service_wallet_options" ? { abortSignal: fake.fetch } : fake.save(name, payload),
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

it("calculates line and combined costs and displays losses as negative", () => {
  expect(serviceTotals(20, 10, 5, [{ quantity: 3, unitCost: 5 }])).toEqual({
    materialCost: 15,
    netProfit: -10,
  });
  expect(serviceTotals(220, 25, 5, [])).toEqual({ materialCost: 0, netProfit: 190 });
});

it.each([
  ["pos", "حفظ والعودة لنقطة البيع"],
  ["quick", "حفظ والعودة للبيع السريع"],
] as const)(
  "saves a free-form service from %s without leaving the sale or creating materials",
  async (source, label) => {
    fake.fetch.mockResolvedValue({ data: [], error: null });
    fake.save.mockReset().mockResolvedValue({ data: "service-id", error: null });
    render(
      <>
        <input aria-label="سلة المبيعات" defaultValue="عنصر في السلة" />
        <QuickServiceButton source={source} />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "تسجيل عمل أو خدمة" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("اسم العمل"), {
      target: { value: "عمل ميداني خاص" },
    });
    fireEvent.change(within(dialog).getByLabelText("الإيراد الإجمالي"), {
      target: { value: "225" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: label }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("سلة المبيعات")).toHaveValue("عنصر في السلة");
    expect(fake.save).toHaveBeenCalledExactlyOnceWith(
      "save_service_order",
      expect.objectContaining({
        _order: expect.objectContaining({
          service_name: "عمل ميداني خاص",
          revenue: 225,
          status: "completed",
        }),
        _materials: [],
      }),
    );
  },
);
