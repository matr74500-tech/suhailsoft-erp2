import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  error: vi.fn(),
  rpc: vi.fn(),
  products: [{ id: "p1", name: "صنف", code: "123", barcode: "123" }],
  warehouses: [
    { id: "w1", name: "الرئيسي" },
    { id: "w2", name: "الفرعي" },
  ],
  invoices: [
    {
      id: "invoice",
      number: "42",
      customer_name: "نقدي",
      customer_id: null,
      warehouse_id: "w1",
      currency_code: "YER",
      exchange_rate_to_yer: 1,
      total_yer: 200,
    },
  ],
  items: [
    { id: "line1", product_id: "p1", warehouse_id: "w1", quantity: 1, unit_price_yer: 100 },
    { id: "line2", product_id: "p1", warehouse_id: "w2", quantity: 1, unit_price_yer: 100 },
  ],
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/BarcodeScanner", () => ({
  BarcodeScanner: ({ onDetected }: { onDetected: (code: string) => void }) => (
    <button onClick={() => onDetected("123")}>مسح</button>
  ),
}));
vi.mock("@/lib/use-auth", () => ({ useAuth: () => ({ canAction: () => true }) }));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixture.products,
    warehouses: fixture.warehouses,
  }),
}));
vi.mock("sonner", () => ({ toast: { error: fixture.error, success: vi.fn() } }));
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Context = React.createContext<(value: string) => void>(() => {});
  return {
    Select: ({
      children,
      onValueChange,
    }: {
      children: ReactNode;
      onValueChange: (value: string) => void;
    }) => (
      <Context.Provider value={onValueChange}>
        <div>{children}</div>
      </Context.Provider>
    ),
    SelectTrigger: ({ children, ...props }: { children: ReactNode }) => (
      <span {...props}>{children}</span>
    ),
    SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SelectValue: () => null,
    SelectItem: ({ children, value }: { children: ReactNode; value: string }) => {
      const change = React.useContext(Context);
      return (
        <button type="button" onClick={() => change(value)}>
          {children}
        </button>
      );
    },
  };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const data =
        table === "sales_invoices"
          ? fixture.invoices
          : table === "sales_items"
            ? fixture.items
            : [];
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        then: (resolve: (value: unknown) => void) =>
          Promise.resolve({ data, error: null }).then(resolve),
      };
      return query;
    },
    rpc: fixture.rpc,
  },
}));

import { ReturnsPage } from "@/routes/returns";

async function openReturn() {
  render(<ReturnsPage />);
  fireEvent.click(await screen.findByRole("button", { name: /#42/ }));
  await screen.findByText("مستودع البيع: الفرعي");
  return screen.getAllByRole("spinbutton");
}

describe("return warehouse", () => {
  beforeEach(() => {
    fixture.error.mockClear();
    fixture.rpc.mockReset().mockResolvedValue({ error: null });
  });

  it("returns a single source line to its own warehouse", async () => {
    const inputs = await openReturn();
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    expect(fixture.rpc).toHaveBeenCalledWith(
      "post_return",
      expect.objectContaining({ _warehouse: "w2" }),
    );
  });

  it("requires an explicit destination for lines from different warehouses", async () => {
    const inputs = await openReturn();
    fireEvent.change(inputs[0]!, { target: { value: "1" } });
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    expect(fixture.error).toHaveBeenCalledWith("اختر مستودع المرتجع");
    expect(fixture.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "الفرعي" }));
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    expect(fixture.rpc).toHaveBeenCalledWith(
      "post_return",
      expect.objectContaining({ _warehouse: "w2" }),
    );
  });

  it("does not silently pick a line when a barcode matches more than one", async () => {
    await openReturn();
    expect(screen.getByRole("status")).toHaveTextContent("سجّل كل بند في مرتجع مستقل");
    fireEvent.click(screen.getByRole("button", { name: "مسح" }));
    expect(fixture.error).toHaveBeenCalledWith(
      "الصنف موجود في أكثر من بند؛ أدخل الكمية في البند المطلوب يدويًا",
    );
  });
});
