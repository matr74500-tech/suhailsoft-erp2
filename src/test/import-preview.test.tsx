import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { it, vi, expect } from "vitest";
import type { ReactNode } from "react";
const fixture = vi.hoisted(() => ({
  products: [
    { id: "a", code: "A", barcode: "123", name: "ساعة", cost: 8, price: 15 },
    { id: "b", code: "B", barcode: "456", name: "مصباح" },
  ],
  write: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({ canPage: () => false, canAction: () => true, canField: () => true }),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixture.products,
    categories: [],
    warehouses: [],
    qty: () => 1,
    categoryName: () => "",
    beginProductImport: () => () => {},
  }),
}));
vi.mock("@/lib/inventory-sheet", () => ({ readInventorySheet: fixture.read }));
vi.mock("@/components/ProductDialog", () => ({ ProductDialog: () => null }));
vi.mock("@/components/BarcodeScanner", () => ({ BarcodeScanner: () => null }));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ update: fixture.write }) },
}));
import { Route } from "@/routes/inventory";
function upload(row: Record<string, unknown>) {
  vi.spyOn(Route, "useSearch").mockReturnValue({ q: "" });
  const Page = Route.options.component!;
  const view = render(<Page />);
  fixture.read.mockResolvedValueOnce([row]);
  fireEvent.change(view.container.querySelector("input[type=file]")!, {
    target: { files: [new File([], "items.xlsx")] },
  });
}
it("previews prices and quantities, writes only confirmed nonblank fields", async () => {
  fixture.write.mockReturnValue({
    eq: () => ({ abortSignal: async () => ({ error: null, count: 1 }) }),
  });
  upload({ الاسم: "ساعة", الباركود: "123", تجزئة: 20, التكلفة: "", الكمية: 7 });
  const confirm = await screen.findByText("تأكيد الاستيراد");
  expect(screen.getByText("الكمية: 7")).toBeInTheDocument();
  expect(screen.getByText("تجزئة: 20")).toBeInTheDocument();
  expect(fixture.write).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(fixture.write).toHaveBeenCalledWith(
      { name: "ساعة", barcode: "123", price: 20 },
      { count: "exact" },
    ),
  );
});
it("rejects ambiguous product identity before saving", async () => {
  fixture.write.mockClear();
  upload({ الاسم: "ساعة", الباركود: "123", الكود: "B" });
  expect(await screen.findByRole("alert")).toHaveTextContent("صنفين مختلفين");
  expect(fixture.write).not.toHaveBeenCalled();
});
