import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  rpc: vi.fn(),
  updateEq: vi.fn(),
  update: vi.fn(),
  queue: vi.fn(),
  reload: vi.fn(),
  patchCache: vi.fn(),
  searchParams: {} as { productId?: string; mode?: string },
  canEditInventory: true,
  canUpdatePrices: true,
  canSeeShelf: true,
  canSeeQty: true,
  canPostTransfer: true,
  products: [
    {
      id: "p1",
      name: "مسمار صلب",
      code: "SC-01",
      barcode: "629100000001",
      custom_barcode: null,
      model_no: null,
      unit: "حبة",
      warehouse_id: "w1",
      shelf: "A-01",
    },
  ],
  warehouses: [
    { id: "w1", name: "المستودع الرئيسي" },
    { id: "w2", name: "المستودع الفرعي" },
  ],
  shelfStock: [
    { product_id: "p1", warehouse_id: "w1", shelf: "A-01", quantity: 5 },
    { product_id: "p1", warehouse_id: "w1", shelf: "B-02", quantity: 3 },
  ],
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({
    options,
    useSearch: () => fixture.searchParams,
  }),
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/BarcodeScanner", () => ({
  BarcodeScanner: ({ onDetected }: { onDetected: (code: string) => void }) => (
    <button type="button" onClick={() => onDetected("629100000001")}>
      مسح باركود
    </button>
  ),
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1" } },
    canPage: () => true,
    canAction: (key: string) => {
      if (key === "transfers.post") return fixture.canPostTransfer;
      if (key === "inventory.edit") return fixture.canEditInventory;
      if (key === "prices.update") return fixture.canUpdatePrices;
      return true;
    },
    canField: (key: string) => {
      if (key === "shelf") return fixture.canSeeShelf;
      if (key === "quantity") return fixture.canSeeQty;
      return true;
    },
  }),
}));

vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixture.products,
    warehouses: fixture.warehouses,
    shelfStock: fixture.shelfStock,
    qty: (productId: string, warehouseId: string) =>
      productId === "p1" && warehouseId === "w1" ? 10 : 0,
    reload: fixture.reload,
  }),
}));

vi.mock("sonner", () => ({
  toast: { error: fixture.error, success: fixture.success },
}));

vi.mock("@/lib/offline/rpc-queue", async (original) => ({
  ...(await original<typeof import("@/lib/offline/rpc-queue")>()),
  enqueueRpc: fixture.queue,
}));

vi.mock("@/lib/offline/inventory-cache", () => ({
  patchCachedInventoryRow: fixture.patchCache,
}));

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
    rpc: fixture.rpc,
    from: () => ({
      update: fixture.update.mockReturnValue({
        eq: fixture.updateEq,
      }),
    }),
  },
}));

import { Route } from "@/routes/transfers";

const TransfersPage = Route.options.component as () => ReactNode;

describe("TransfersPage — shelf transfers and default shelf change", () => {
  beforeEach(() => {
    fixture.error.mockClear();
    fixture.success.mockClear();
    fixture.rpc.mockReset().mockResolvedValue({ error: null });
    fixture.update.mockClear();
    fixture.updateEq.mockReset().mockResolvedValue({ error: null });
    fixture.queue.mockReset().mockResolvedValue(undefined);
    fixture.reload.mockReset().mockResolvedValue(undefined);
    fixture.patchCache.mockReset().mockResolvedValue(undefined);
    fixture.searchParams = {};
    fixture.canEditInventory = true;
    fixture.canUpdatePrices = true;
    fixture.canSeeShelf = true;
    fixture.canSeeQty = true;
    fixture.canPostTransfer = true;
  });

  it("transfers all stock from one shelf to another inside the same warehouse", async () => {
    render(<TransfersPage />);

    // Select product via barcode scan
    fireEvent.click(screen.getByRole("button", { name: "مسح باركود" }));

    // Shelf allocation cards appear (A-01: 5, B-02: 3, unassigned: 2)
    expect(screen.getByText("رف A-01")).toBeInTheDocument();
    expect(screen.getByText("رف B-02")).toBeInTheDocument();
    expect(screen.getByText("غير موزع على رف")).toBeInTheDocument();

    // Click "نقل الكل" for shelf A-01
    const moveAllButtons = screen.getAllByRole("button", { name: "نقل الكل" });
    fireEvent.click(moveAllButtons[0]!);

    // Choose destination shelf B-02
    fireEvent.change(screen.getByLabelText("رف الوجهة"), { target: { value: "B-02" } });

    fireEvent.click(screen.getByRole("button", { name: "تنفيذ النقل بين الرفوف" }));

    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    expect(fixture.rpc).toHaveBeenCalledWith(
      "transfer_shelf_stock_offline",
      expect.objectContaining({
        _product: "p1",
        _from_wh: "w1",
        _to_wh: "w1",
        _from_shelf: "A-01",
        _to_shelf: "B-02",
        _qty: 5,
      }),
    );
    await waitFor(() => expect(fixture.reload).toHaveBeenCalledTimes(1));
  });

  it("blocks transfer when source and destination shelf are identical", () => {
    render(<TransfersPage />);
    fireEvent.click(screen.getByRole("button", { name: "مسح باركود" }));

    fireEvent.change(screen.getByLabelText("رف المصدر"), { target: { value: "A-01" } });
    fireEvent.change(screen.getByLabelText("رف الوجهة"), { target: { value: "A-01" } });
    fireEvent.change(screen.getByLabelText(/الكمية/), { target: { value: "2" } });

    expect(
      screen.getByText("رف المصدر ورف الوجهة متطابقان. اختر رفًا مختلفًا للوجهة."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تنفيذ النقل بين الرفوف" })).toBeDisabled();
  });

  it("updates a product default shelf from the change_shelf tab", async () => {
    render(<TransfersPage />);
    fireEvent.click(screen.getByRole("tab", { name: "تغيير الرف الافتراضي" }));
    fireEvent.click(screen.getByRole("button", { name: "مسح باركود" }));

    const input = screen.getByLabelText("الرف الجديد");
    fireEvent.change(input, { target: { value: "C-03" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ الرف الجديد" }));

    await waitFor(() => expect(fixture.updateEq).toHaveBeenCalledTimes(1));
    expect(fixture.update).toHaveBeenCalledWith(expect.objectContaining({ shelf: "C-03" }));
    expect(fixture.updateEq).toHaveBeenCalledWith("id", "p1");
    await waitFor(() => expect(fixture.reload).toHaveBeenCalledTimes(1));
  });

  it("disables saving default shelf when user lacks inventory.edit and prices.update", () => {
    fixture.canEditInventory = false;
    fixture.canUpdatePrices = false;
    render(<TransfersPage />);
    fireEvent.click(screen.getByRole("tab", { name: "تغيير الرف الافتراضي" }));
    fireEvent.click(screen.getByRole("button", { name: "مسح باركود" }));

    expect(screen.getByText(/تغيير الرف الافتراضي يتطلب صلاحية تعديل الأصناف/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حفظ الرف الجديد" })).toBeDisabled();
  });

  it("keeps cross-warehouse transfers working on the warehouse tab", async () => {
    render(<TransfersPage />);
    fireEvent.click(screen.getByRole("tab", { name: "تحويل بين المستودعات" }));
    fireEvent.click(screen.getByRole("button", { name: "مسح باركود" }));

    // Choose destination warehouse w2 (second button labeled المستودع الفرعي)
    const destButtons = screen.getAllByRole("button", { name: "المستودع الفرعي" });
    fireEvent.click(destButtons[destButtons.length - 1]!);

    fireEvent.change(screen.getByLabelText("رف المصدر"), { target: { value: "A-01" } });
    fireEvent.change(screen.getByLabelText("رف الوجهة"), { target: { value: "D-01" } });
    fireEvent.change(screen.getByLabelText(/الكمية/), { target: { value: "4" } });

    fireEvent.click(screen.getByRole("button", { name: "تنفيذ التحويل" }));

    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    expect(fixture.rpc).toHaveBeenCalledWith(
      "transfer_shelf_stock_offline",
      expect.objectContaining({
        _product: "p1",
        _from_wh: "w1",
        _to_wh: "w2",
        _from_shelf: "A-01",
        _to_shelf: "D-01",
        _qty: 4,
      }),
    );
    await waitFor(() => expect(fixture.reload).toHaveBeenCalledTimes(1));
  });
});
