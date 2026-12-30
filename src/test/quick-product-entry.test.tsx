import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: state.rpc },
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    canAction: () => true,
    canField: () => true,
  }),
}));

vi.mock("@/components/BarcodeScanner", () => ({
  BarcodeScanner: ({ onDetected }: { onDetected: (code: string) => void }) => (
    <button type="button" onClick={() => onDetected("628700112233")}>
      مسح بالكاميرا
    </button>
  ),
}));

vi.mock("sonner", () => ({
  toast: {
    success: state.success,
    error: state.error,
    info: state.info,
  },
}));

import { QuickProductEntryDialog } from "@/components/stocktake/QuickProductEntryDialog";

describe("QuickProductEntryDialog", () => {
  beforeEach(() => {
    state.rpc.mockReset().mockResolvedValue({ data: "ok", error: null });
    state.success.mockReset();
    state.error.mockReset();
    state.info.mockReset();
  });

  it("saves consecutive products while keeping sticky shelf and defaults, and resets item fields", async () => {
    const onSaved = vi.fn();
    render(
      <QuickProductEntryDialog
        open
        onOpenChange={vi.fn()}
        initialBarcode="628900111222"
        defaultWarehouseId="w1"
        categories={[{ id: "c1", name: "عام" } as never]}
        warehouses={[{ id: "w1", name: "الرئيسي" } as never]}
        units={[{ id: "u1", name: "حبة" } as never]}
        onSaved={onSaved}
      />,
    );

    const barcodeInput = screen.getByLabelText("الباركود (اختياري)") as HTMLInputElement;
    const nameInput = screen.getByLabelText("اسم الصنف *") as HTMLInputElement;
    const priceInput = screen.getByLabelText("سعر البيع *") as HTMLInputElement;
    const shelfInput = screen.getByLabelText("موقع الرف (اختياري)") as HTMLInputElement;

    expect(barcodeInput.value).toBe("628900111222");

    fireEvent.change(nameInput, { target: { value: "عصير مانجو" } });
    fireEvent.change(priceInput, { target: { value: "350" } });
    fireEvent.change(shelfInput, { target: { value: "B3" } });

    fireEvent.click(screen.getByRole("button", { name: /حفظ وإضافة التالي/ }));

    await waitFor(() => expect(state.rpc).toHaveBeenCalledTimes(1));
    expect(state.rpc).toHaveBeenCalledWith(
      "save_product_offline",
      expect.objectContaining({
        _product: expect.objectContaining({
          name: "عصير مانجو",
          barcode: "628900111222",
          price: 350,
          shelf: "B3",
          category_id: "c1",
          warehouse_id: "w1",
        }),
        _balances: [{ warehouse_id: "w1", quantity: 1 }],
      }),
    );

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    // Item fields cleared for the next item while locked shelf stays intact.
    expect(nameInput.value).toBe("");
    expect(barcodeInput.value).toBe("");
    expect(shelfInput.value).toBe("B3");
  });
});
