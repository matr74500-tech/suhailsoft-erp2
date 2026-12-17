import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  product: {
    id: "p1",
    name: "أرز",
    code: "0001",
    unit: "حبة",
    price: 20,
    cost: 8,
    category_id: "c1",
    warehouse_id: "w1",
    updated_at: "2026-01-01",
  },
  update: vi.fn(),
  insert: vi.fn(),
  success: vi.fn(),
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: ReactNode }) => <a href="/inventory">{children}</a>,
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user" } },
    canAction: () => true,
    canField: () => true,
  }),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({ loading: false, qty: () => 0, beginProductImport: () => () => {} }),
}));
vi.mock("@/lib/visible-products", () => ({
  loadVisibleProducts: async () => ({ data: [{ ...fixture.product }], error: null }),
  findVisibleProduct: async () => ({ ...fixture.product }),
}));
vi.mock("sonner", () => ({ toast: { success: fixture.success, error: vi.fn(), info: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        order: async () => ({
          data:
            table === "categories" ? [{ id: "c1", name: "فئة" }] : [{ id: "w1", name: "مستودع" }],
          error: null,
        }),
      }),
      update: fixture.update,
      insert: fixture.insert,
    }),
  },
}));
import { Route } from "@/routes/admin/inventory";

const csv =
  'name,code,unit,price,category_id,warehouse_id,cost,stock\n"أرز, فاخر",0001,حبة,25,c1,w1,,12';
async function upload(contents = csv) {
  const Page = Route.options.component!;
  const view = render(<Page />);
  await screen.findByRole("row", { name: /أرز/ });
  const file = new File([contents], "products.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => contents });
  fireEvent.change(view.container.querySelector("input[type=file]")!, {
    target: { files: [file] },
  });
  return screen.findByRole("dialog", { name: "مراجعة استيراد CSV" });
}
beforeEach(() => {
  fixture.product = {
    id: "p1",
    name: "أرز",
    code: "0001",
    unit: "حبة",
    price: 20,
    cost: 8,
    category_id: "c1",
    warehouse_id: "w1",
    updated_at: "2026-01-01",
  };
  fixture.update.mockReset().mockImplementation(() => ({
    eq: () => ({ abortSignal: async () => ({ error: null, count: 1, status: 204 }) }),
  }));
  fixture.insert.mockReset();
  fixture.success.mockReset();
});

it("shows a preview without writing; confirms only changed fields", async () => {
  const dialog = await upload();
  expect(within(dialog).getByText("أرز, فاخر")).toBeInTheDocument();
  expect(dialog).toHaveTextContent("الكميات في الملف لا تغيّر أرصدة المستودعات");
  expect(fixture.update).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "تأكيد الاستيراد" }));
  await waitFor(() =>
    expect(fixture.update).toHaveBeenCalledWith(
      { name: "أرز, فاخر", price: 25 },
      { count: "exact" },
    ),
  );
  expect(fixture.insert).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(fixture.success).toHaveBeenCalledWith("تمت إضافة 0 وتحديث 1 صنف، و0 دون تغيير"),
  );
});

it("cancels without writing", async () => {
  const dialog = await upload();
  fireEvent.click(within(dialog).getByRole("button", { name: "إلغاء" }));
  expect(fixture.update).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("does not overwrite a product changed since preview even without a timestamp change", async () => {
  const dialog = await upload();
  fixture.product.name = "تعديل آخر";
  fireEvent.click(within(dialog).getByRole("button", { name: "تأكيد الاستيراد" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("تغير الصنف منذ المعاينة");
  expect(fixture.update).not.toHaveBeenCalled();
});

it("reports confirmed rows when a later row is rejected", async () => {
  fixture.insert.mockReturnValue({
    abortSignal: async () => ({ error: { message: "duplicate" }, status: 409, count: null }),
  });
  const dialog = await upload(csv + "\nسكر,0002,حبة,10,c1,w1,,");
  fireEvent.click(within(dialog).getByRole("button", { name: "تأكيد الاستيراد" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("تم تأكيد إضافة 0 وتحديث 1");
  expect(fixture.update).toHaveBeenCalledTimes(1);
  expect(fixture.insert).toHaveBeenCalledTimes(1);
});
