import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  rpcCalls: [] as { fn: string; args: unknown }[],
  updateCalls: [] as unknown[],
}));

function chainResult(data: unknown[] = []) {
  const result = Promise.resolve({ data, error: null });
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    order: () => chain,
    update: (payload: unknown) => {
      state.updateCalls.push(payload);
      return chain;
    },
    insert: () => chain,
    single: () => Promise.resolve({ data: { id: "p-new" }, error: null }),
    then: result.then.bind(result),
  };
  return chain;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => chainResult([]),
    rpc: vi.fn((fn: string, args: unknown) => {
      state.rpcCalls.push({ fn, args });
      return Promise.resolve({ data: null, error: null });
    }),
  },
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1" } },
    canField: () => true,
    canAction: () => true,
    can: () => true,
    roles: ["admin"],
  }),
}));

vi.mock("@/components/BarcodeScanner", () => ({
  BarcodeScanner: ({ onDetected }: { onDetected: (code: string) => void }) => (
    <button type="button" onClick={() => onDetected("628100123456")}>
      مسح بالكاميرا
    </button>
  ),
}));

vi.mock("sonner", () => ({
  toast: {
    info: state.info,
    success: state.success,
    error: state.error,
  },
}));

import { ProductDialog } from "@/components/ProductDialog";

function renderProductDialog(props: Partial<Parameters<typeof ProductDialog>[0]> = {}) {
  return render(
    <ProductDialog
      open
      onOpenChange={vi.fn()}
      categories={[]}
      warehouses={[]}
      units={[]}
      fields={[]}
      {...props}
    />,
  );
}

function sendF8Scan(code: string) {
  fireEvent.keyDown(document.body, { key: "F8" });
  for (const ch of code) {
    fireEvent.keyDown(document.body, { key: ch });
  }
  fireEvent.keyDown(document.body, { key: "Enter" });
}

describe("ProductDialog enhancements", () => {
  beforeEach(() => {
    state.info.mockReset();
    state.success.mockReset();
    state.error.mockReset();
    state.rpcCalls = [];
    state.updateCalls = [];
  });

  it("captures barcode scans into manufacturer barcode and prevents accidental double scans", () => {
    renderProductDialog();
    const barcodeInput = screen.getByLabelText("الباركود الأساسي (المصنع)") as HTMLInputElement;

    sendF8Scan("628100123456");
    expect(barcodeInput.value).toBe("628100123456");

    // Second scan of identical code keeps it once and notifies the user.
    sendF8Scan("628100123456");
    expect(barcodeInput.value).toBe("628100123456");
    expect(state.info).toHaveBeenCalledWith(expect.stringContaining("مرة واحدة"));

    // Keyboard wedge scan landing directly inside input as concatenated duplicate collapses too.
    fireEvent.change(barcodeInput, { target: { value: "628100123456628100123456" } });
    expect(barcodeInput.value).toBe("628100123456");
  });

  it("provides device contact picker for inline supplier creation inside ProductDialog", async () => {
    const selectMock = vi
      .fn()
      .mockResolvedValue([{ name: ["مورد النور"], tel: ["+967 777-112-233"] }]);
    Object.defineProperty(navigator, "contacts", {
      configurable: true,
      value: { select: selectMock },
    });
    if (!("ContactsManager" in window)) {
      Object.defineProperty(window, "ContactsManager", {
        configurable: true,
        value: class {},
      });
    }

    try {
      renderProductDialog();
      fireEvent.click(screen.getByRole("button", { name: /مورد جديد/ }));

      const contactsBtn = screen.getByRole("button", { name: /إدخال الرقم من جهات اتصال الجهاز/ });
      fireEvent.click(contactsBtn);

      await waitFor(() => expect(selectMock).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByDisplayValue("+967777112233")).toBeInTheDocument());
      expect(screen.getByDisplayValue("مورد النور")).toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(navigator, "contacts");
    }
  });

  it("allows adding a new category with a custom code prefix", async () => {
    renderProductDialog({
      categories: [{ id: "cat-1", name: "عام", prefix: "ITM", next_seq: 1, created_at: "" }],
    });

    fireEvent.click(screen.getByRole("button", { name: /فئة جديدة/ }));

    const nameInput = screen.getByPlaceholderText("مثال: إلكترونيات، عطور، حلويات");
    const prefixInput = screen.getByPlaceholderText("مثال: ELEC أو PRF أو ITM");

    fireEvent.change(nameInput, { target: { value: "أجهزة كهربائية" } });
    fireEvent.change(prefixInput, { target: { value: "ELEC" } });

    fireEvent.click(screen.getByRole("button", { name: /حفظ الفئة/ }));

    await waitFor(() => {
      expect(state.rpcCalls).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fn: "save_catalog_setting_offline",
            args: expect.objectContaining({
              _table: "categories",
              _record: { name: "أجهزة كهربائية", prefix: "ELEC" },
            }),
          }),
        ]),
      );
    });
    expect(state.success).toHaveBeenCalledWith("تمت إضافة الفئة بنجاح");
  });

  it("allows editing an existing category and updating its prefix", async () => {
    const existingCat = {
      id: "cat-1",
      name: "إلكترونيات",
      prefix: "ELEC",
      next_seq: 1,
      created_at: "",
    };
    renderProductDialog({
      product: {
        id: "prod-1",
        name: "تلفاز 55 بوصة",
        code: "ELEC-0001",
        custom_barcode: "6280001",
        barcode: "1234567890",
        category_id: "cat-1",
        shelf: "رف A1",
        unit: "حبة",
        cost: 100,
        price: 150,
        price_special: 0,
        price_half: 0,
        price_wholesale: 0,
        price_bulk: 0,
        reorder_level: 5,
        reorder_qty: 10,
        warehouse_id: null,
        major_unit: null,
        pack_capacity: 1,
        description: null,
        model_no: null,
        image_url: null,
        supplier: null,
        attributes: {},
        created_at: "",
        updated_at: "",
      },
      categories: [existingCat],
    });

    // Click "تعديل الفئة"
    fireEvent.click(screen.getByRole("button", { name: /تعديل الفئة/ }));

    const editNameInput = screen.getByDisplayValue("إلكترونيات");
    const editPrefixInput = screen.getByDisplayValue("ELEC");

    fireEvent.change(editNameInput, { target: { value: "إلكترونيات وتقنية" } });
    fireEvent.change(editPrefixInput, { target: { value: "TECH" } });

    fireEvent.click(screen.getByRole("button", { name: /حفظ تعديل الفئة/ }));

    await waitFor(() => {
      expect(state.rpcCalls).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fn: "save_catalog_setting_offline",
            args: expect.objectContaining({
              _id: "cat-1",
              _table: "categories",
              _record: { name: "إلكترونيات وتقنية", prefix: "TECH" },
            }),
          }),
        ]),
      );
    });
    expect(state.success).toHaveBeenCalledWith("تم تعديل الفئة وبداية الكود بنجاح");
  });

  it("allows manager to edit product code, apply category prefix, change shelf, and edit manufacturer barcode", async () => {
    const existingCat = {
      id: "cat-1",
      name: "إلكترونيات",
      prefix: "TECH",
      next_seq: 1,
      created_at: "",
    };
    const savedProduct = {
      id: "prod-1",
      name: "راوتر واي فاي",
      code: "OLD-0042",
      custom_barcode: "6289999",
      barcode: "8801122334455",
      category_id: "cat-1",
      shelf: "رف B1",
      unit: "حبة",
      cost: 40,
      price: 60,
      price_special: 0,
      price_half: 0,
      price_wholesale: 0,
      price_bulk: 0,
      reorder_level: 2,
      reorder_qty: 5,
      warehouse_id: null,
      major_unit: null,
      pack_capacity: 1,
      description: null,
      model_no: null,
      image_url: null,
      supplier: null,
      attributes: {},
      created_at: "",
      updated_at: "",
    };

    renderProductDialog({
      product: savedProduct,
      categories: [existingCat],
    });

    // Check manager badges are rendered
    expect(screen.getByText("صلاحية المدير: تعديل متاح")).toBeInTheDocument();
    expect(screen.getByText("صلاحية المدير: تعديل وحفظ متاح")).toBeInTheDocument();
    expect(screen.getByText("تعديل الرف متاح للمدير")).toBeInTheDocument();

    // Verify Apply Category Prefix button exists and updates code
    const applyPrefixBtn = screen.getByRole("button", { name: /تطبيق بداية كود الفئة \(TECH\)/ });
    fireEvent.click(applyPrefixBtn);

    const codeInput = screen.getByLabelText("كود الصنف (الداخلي)") as HTMLInputElement;
    expect(codeInput.value).toBe("TECH-0042");

    // Modify shelf using quick suggestion chip
    fireEvent.click(screen.getByRole("button", { name: "واجهة العرض" }));
    const shelfInput = screen.getByLabelText("موقع الرف / الخزنة") as HTMLInputElement;
    expect(shelfInput.value).toBe("واجهة العرض");

    // Clear and change manufacturer barcode
    const clearBarcodeBtn = screen.getByTitle("تفريغ الباركود");
    fireEvent.click(clearBarcodeBtn);
    const barcodeInput = screen.getByLabelText("الباركود الأساسي (المصنع)") as HTMLInputElement;
    expect(barcodeInput.value).toBe("");
    fireEvent.change(barcodeInput, { target: { value: "9988776655443" } });

    // Submit form
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$/ }));

    await waitFor(() => {
      expect(state.updateCalls.length).toBeGreaterThan(0);
      const lastUpdate = state.updateCalls[state.updateCalls.length - 1] as Record<string, unknown>;
      expect(lastUpdate).toMatchObject({
        code: "TECH-0042",
        shelf: "واجهة العرض",
        barcode: "9988776655443",
      });
    });
  });
});
