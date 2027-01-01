import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  silentPrint: vi.fn(),
  rpcCalls: [] as { fn: string; args: unknown }[],
  updateCalls: [] as unknown[],
  insertCalls: [] as unknown[],
  fromCalls: [] as string[],
  orFilters: [] as string[],
  visibleProducts: [] as Record<string, unknown>[],
  authOverride: null as null | {
    can?: () => boolean;
    canAction?: (key: string) => boolean;
    canPage?: (key: string) => boolean;
    canField?: (key: string) => boolean;
    roles?: string[];
  },
}));

function chainResult(table = "") {
  const isVisibleProducts = table === "visible_products";
  let rows: unknown[] = isVisibleProducts ? state.visibleProducts : [];
  const makePromise = () => Promise.resolve({ data: rows, error: null });
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    or: (filter: string) => {
      state.orFilters.push(filter);
      if (isVisibleProducts) {
        const values = Array.from(filter.matchAll(/\.eq\.([^,]+)/g)).map((m) => m[1]);
        rows = state.visibleProducts.filter((p) =>
          values.some((v) => p["barcode"] === v || p["custom_barcode"] === v || p["code"] === v),
        );
      }
      return chain;
    },
    limit: (n: number) => {
      rows = rows.slice(0, n);
      return chain;
    },
    order: () => chain,
    update: (payload: unknown) => {
      state.updateCalls.push(payload);
      return chain;
    },
    insert: (payload: unknown) => {
      state.insertCalls.push(payload);
      return chain;
    },
    single: () =>
      Promise.resolve({
        data: {
          id: "p-new",
          code: "ELEC-0009",
          custom_barcode: "6281000000014",
          barcode: null,
          name: "منتج جديد",
          price: 50,
        },
        error: null,
      }),
    then: (
      onFulfilled?: ((value: { data: unknown[]; error: null }) => unknown) | null,
      onRejected?: ((reason: unknown) => unknown) | null,
    ) => makePromise().then(onFulfilled, onRejected),
  };
  return chain;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      state.fromCalls.push(table);
      return chainResult(table);
    },
    rpc: vi.fn((fn: string, args: unknown) => {
      state.rpcCalls.push({ fn, args });
      return Promise.resolve({ data: null, error: null });
    }),
  },
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1" } },
    canField: (k: string) => (state.authOverride?.canField ? state.authOverride.canField(k) : true),
    canAction: (k: string) =>
      state.authOverride?.canAction ? state.authOverride.canAction(k) : true,
    canPage: (k: string) => (state.authOverride?.canPage ? state.authOverride.canPage(k) : true),
    can: () => (state.authOverride?.can ? state.authOverride.can() : true),
    roles: state.authOverride?.roles ?? ["admin"],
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

vi.mock("@/lib/direct-print", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/direct-print")>();
  return {
    ...actual,
    silentPrintHtmlInIframe: (...args: unknown[]) => state.silentPrint(...args),
  };
});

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
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
    state.info.mockReset();
    state.success.mockReset();
    state.error.mockReset();
    state.silentPrint.mockReset();
    state.rpcCalls = [];
    state.updateCalls = [];
    state.insertCalls = [];
    state.fromCalls = [];
    state.orFilters = [];
    state.visibleProducts = [];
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
        branch_id: null,
        expiry_date: null,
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
      branch_id: null,
      expiry_date: null,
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

  it("hides removed unnecessary fields in the streamlined new product dialog", () => {
    renderProductDialog();

    expect(screen.queryByText("الوصف والمواصفات")).not.toBeInTheDocument();
    expect(screen.queryByText("رقم الصنف / الموديل")).not.toBeInTheDocument();
    expect(screen.queryByText("الوحدة الكبرى")).not.toBeInTheDocument();
    expect(screen.queryByText("كمية إعادة التوريد")).not.toBeInTheDocument();
    expect(screen.queryByText("تاريخ الانتهاء")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /توليد ذكي/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /رابط URL/ })).not.toBeInTheDocument();
  });

  it("collapses optional custom units by default and shows add button when expanded", () => {
    renderProductDialog();

    const toggleBtn = screen.getByRole("button", { name: /وحدة خاصة بالصنف \(اختياري\)/ });
    expect(toggleBtn).toBeInTheDocument();
    expect(
      screen.getByText(/حبة=1 · نص شدة=5 · نص درزن=6 · شدة=10 · درزن=12 · باكت صغير=10/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /إضافة وحدة/ })).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(screen.getByRole("button", { name: /إضافة وحدة/ })).toBeInTheDocument();
  });

  it("prints exact requested count directly using custom_barcode on a saved product", () => {
    renderProductDialog({
      product: {
        id: "prod-print",
        name: "شاحن سريع",
        code: "ELC-0010",
        custom_barcode: "6281000000014",
        barcode: "9990001112223",
        category_id: null,
        shelf: null,
        unit: "حبة",
        cost: 20,
        price: 35,
        price_special: 0,
        price_half: 0,
        price_wholesale: 0,
        price_bulk: 0,
        reorder_level: 0,
        reorder_qty: 0,
        warehouse_id: null,
        major_unit: null,
        pack_capacity: 1,
        description: null,
        model_no: null,
        image_url: null,
        supplier: null,
        attributes: {},
        branch_id: null,
        expiry_date: null,
        created_at: "",
        updated_at: "",
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "6" }));
    const countInput = document.getElementById("direct-print-label-count") as HTMLInputElement;
    expect(countInput.value).toBe("6");

    fireEvent.click(screen.getByRole("button", { name: /طباعة مباشرة/ }));
    expect(state.silentPrint).toHaveBeenCalledTimes(1);
    const printedHtml = state.silentPrint.mock.calls[0]?.[0] as string;
    const labelCount = (printedHtml.match(/class="label-card"/g) ?? []).length;
    expect(labelCount).toBe(6);
    expect(printedHtml).toContain("6281000000014");
    expect(printedHtml).toContain("شاحن سريع");
  });

  it("saves a new product and prints its DB-generated custom_barcode via save-and-print button", async () => {
    renderProductDialog();

    const nameInput = screen.getByLabelText(/اسم الصنف/);
    fireEvent.change(nameInput, { target: { value: "منتج جديد" } });

    const priceInput = screen.getByLabelText(/سعر البيع \(تجزئة\)/);
    fireEvent.change(priceInput, { target: { value: "50" } });

    fireEvent.click(screen.getByRole("button", { name: "10" }));
    fireEvent.click(screen.getByRole("button", { name: /حفظ وطباعة الكود/ }));

    await waitFor(() => {
      expect(state.insertCalls.length).toBe(1);
      expect(state.silentPrint).toHaveBeenCalledTimes(1);
    });

    const printedHtml = state.silentPrint.mock.calls[0]?.[0] as string;
    const labelCount = (printedHtml.match(/class="label-card"/g) ?? []).length;
    expect(labelCount).toBe(10);
    expect(printedHtml).toContain("6281000000014");
  });

  it("does not overwrite omitted legacy fields when updating an existing product", async () => {
    renderProductDialog({
      product: {
        id: "prod-keep",
        name: "جهاز قديم",
        code: "OLD-0001",
        custom_barcode: "6281000000014",
        barcode: "1112223334445",
        category_id: null,
        shelf: "رف 1",
        unit: "حبة",
        cost: 10,
        price: 25,
        price_special: 0,
        price_half: 0,
        price_wholesale: 0,
        price_bulk: 0,
        reorder_level: 7,
        reorder_qty: 20,
        warehouse_id: null,
        major_unit: "كرتون",
        pack_capacity: 12,
        description: "وصف مهم يجب عدم حذفه",
        model_no: "MDL-99",
        image_url: null,
        supplier: null,
        attributes: {},
        branch_id: null,
        expiry_date: null,
        created_at: "",
        updated_at: "",
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /^حفظ$/ }));

    await waitFor(() => {
      expect(state.updateCalls.length).toBe(1);
    });

    const payload = state.updateCalls[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("description");
    expect(payload).not.toHaveProperty("model_no");
    expect(payload).not.toHaveProperty("major_unit");
    expect(payload).not.toHaveProperty("reorder_level");
    expect(payload).not.toHaveProperty("reorder_qty");
    expect(payload).not.toHaveProperty("expiry_date");
  });

  it("leaves carton pack capacity empty by default and saves 0 (no carton unit) instead of 1", async () => {
    renderProductDialog();

    const packInput = screen.getByLabelText("سعة الكرتون (اختياري)") as HTMLInputElement;
    expect(packInput.value).toBe("");
    expect(packInput.placeholder).toBe("بدون كرتون");
    expect(screen.getByText("اتركه فارغاً ليبقى الصنف بدون وحدة كرتون.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/اسم الصنف/), { target: { value: "صنف بدون كرتون" } });
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$/ }));

    await waitFor(() => {
      expect(state.insertCalls.length).toBe(1);
    });

    const inserted = state.insertCalls[0] as Record<string, unknown>;
    expect(inserted["pack_capacity"]).toBe(0);
  });

  it("enables carton unit preview when > 1 and clears back to 0 when removed", async () => {
    renderProductDialog();

    const packInput = screen.getByLabelText("سعة الكرتون (اختياري)") as HTMLInputElement;
    fireEvent.change(packInput, { target: { value: "24" } });
    expect(screen.getByText("سيتم تفعيل: كرتون (24) · نص كرتون (12)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "إزالة وحدة الكرتون" }));
    expect(packInput.value).toBe("");

    fireEvent.change(screen.getByLabelText(/اسم الصنف/), { target: { value: "صنف أُزيل كرتونه" } });
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$/ }));

    await waitFor(() => {
      expect(state.insertCalls.length).toBe(1);
    });
    const inserted = state.insertCalls[0] as Record<string, unknown>;
    expect(inserted["pack_capacity"]).toBe(0);
  });

  it("shows only the selected warehouse opening balance unless كل المستودعات is chosen", async () => {
    const warehouses = [
      { id: "wh-1", name: "المستودع الرئيسي", branch_id: null, created_at: "", location: null },
      { id: "wh-2", name: "فرع السوق", branch_id: null, created_at: "", location: null },
    ];
    renderProductDialog({ warehouses });

    // Defaults to first warehouse only.
    expect(document.getElementById("initial-stock-wh-1")).toBeInTheDocument();
    expect(document.getElementById("initial-stock-wh-2")).not.toBeInTheDocument();

    // Switch default warehouse dropdown to "كل المستودعات".
    fireEvent.click(screen.getByRole("combobox", { name: "المستودع الافتراضي" }));
    fireEvent.click(await screen.findByRole("option", { name: "كل المستودعات" }));

    expect(document.getElementById("initial-stock-wh-1")).toBeInTheDocument();
    expect(document.getElementById("initial-stock-wh-2")).toBeInTheDocument();
  });

  it("labels وحدة الإدخال, calculates all unit balances automatically, and saves full opening balance metadata with product data", async () => {
    const warehouses = [
      { id: "wh-1", name: "المستودع الرئيسي", branch_id: null, created_at: "", location: null },
    ];
    renderProductDialog({ warehouses });

    expect(screen.getByText("وحدة الإدخال")).toBeInTheDocument();
    expect(screen.queryByText("الوحدة الأساسية")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("موقع الرف / الخزنة"), { target: { value: "رف A3" } });
    fireEvent.click(screen.getByRole("combobox", { name: "وحدة الإدخال" }));
    fireEvent.click(await screen.findByRole("option", { name: "درزن (×12)" }));

    const qtyInput = document.getElementById("initial-stock-wh-1") as HTMLInputElement;
    fireEvent.change(qtyInput, { target: { value: "2" } });

    expect(screen.getByText("2 درزن = 24 حبة")).toBeInTheDocument();
    const breakdownHeading = screen.getByText(
      "الرصيد المحسوب تلقائياً بكل الوحدات (يُحفظ في «المستودع الرئيسي»):",
    );
    const breakdownBox = within(breakdownHeading.parentElement as HTMLElement);
    expect(breakdownBox.getByText("حبة")).toBeInTheDocument();
    expect(breakdownBox.getByText("24")).toBeInTheDocument();
    expect(breakdownBox.getByText("نص شدة (×5)")).toBeInTheDocument();
    expect(breakdownBox.getByText("4.8")).toBeInTheDocument();
    expect(breakdownBox.getByText("باكت صغير (×10)")).toBeInTheDocument();
    expect(breakdownBox.getByText("درزن (×12)")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/اسم الصنف/), { target: { value: "بطارية AA" } });
    fireEvent.click(screen.getByRole("button", { name: /^حفظ$/ }));

    await waitFor(() => {
      expect(state.insertCalls.length).toBe(1);
      expect(state.rpcCalls).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fn: "save_product_opening_balances",
            args: expect.objectContaining({
              _balances: [
                {
                  warehouse_id: "wh-1",
                  quantity: 24,
                  shelf: "رف A3",
                  entry_unit: "درزن",
                  entry_quantity: 2,
                  entry_factor: 12,
                  unit_balances: [
                    { unit_name: "حبة", factor: 1, balance: 24 },
                    { unit_name: "نص شدة", factor: 5, balance: 4.8 },
                    { unit_name: "نص درزن", factor: 6, balance: 4 },
                    { unit_name: "شدة", factor: 10, balance: 2.4 },
                    { unit_name: "درزن", factor: 12, balance: 2 },
                    { unit_name: "باكت صغير", factor: 10, balance: 2.4 },
                  ],
                },
              ],
            }),
          }),
        ]),
      );
    });

    const inserted = state.insertCalls[0] as Record<string, unknown>;
    expect(inserted["unit"]).toBe("حبة");
    expect(inserted["warehouse_id"]).toBe("wh-1");
    expect(state.success).toHaveBeenCalledWith(
      expect.stringContaining("حفظ الرصيد الافتتاحي (24 حبة) في المستودع الرئيسي"),
    );
  });

  it("shows combined base and unit totals across warehouses when كل المستودعات is selected", async () => {
    const warehouses = [
      { id: "wh-1", name: "المستودع الرئيسي", branch_id: null, created_at: "", location: null },
      { id: "wh-2", name: "فرع السوق", branch_id: null, created_at: "", location: null },
    ];
    renderProductDialog({ warehouses });

    fireEvent.click(screen.getByRole("combobox", { name: "المستودع الافتراضي" }));
    fireEvent.click(await screen.findByRole("option", { name: "كل المستودعات" }));

    fireEvent.click(screen.getByRole("combobox", { name: "وحدة الإدخال" }));
    fireEvent.click(await screen.findByRole("option", { name: "شدة (×10)" }));

    fireEvent.change(document.getElementById("initial-stock-wh-1") as HTMLInputElement, {
      target: { value: "2" },
    });
    fireEvent.change(document.getElementById("initial-stock-wh-2") as HTMLInputElement, {
      target: { value: "1" },
    });

    expect(screen.getByText("إجمالي كل المستودعات: 30 حبة")).toBeInTheDocument();
  });

  it("defaults to A4-40 barcode sheets and switches between A4-65 and thermal layouts", () => {
    renderProductDialog({
      product: {
        id: "prod-a4",
        name: "قلم حبر",
        code: "STN-0001",
        custom_barcode: "6281000000014",
        barcode: null,
        category_id: null,
        shelf: null,
        unit: "حبة",
        cost: 2,
        price: 5,
        price_special: 0,
        price_half: 0,
        price_wholesale: 0,
        price_bulk: 0,
        reorder_level: 0,
        reorder_qty: 0,
        warehouse_id: null,
        major_unit: null,
        pack_capacity: 0,
        description: null,
        model_no: null,
        image_url: null,
        supplier: null,
        attributes: {},
        branch_id: null,
        expiry_date: null,
        created_at: "",
        updated_at: "",
      },
    });

    const a4_40Btn = screen.getByRole("button", { name: "A4 · 40 ملصق" });
    const a4_65Btn = screen.getByRole("button", { name: "A4 · 65 ملصق" });
    const thermalBtn = screen.getByRole("button", { name: "حراري 50×30" });

    expect(a4_40Btn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "40" }));
    fireEvent.click(screen.getByRole("button", { name: /طباعة مباشرة/ }));
    const html40 = state.silentPrint.mock.calls[0]?.[0] as string;
    expect((html40.match(/class="label-sheet"/g) ?? []).length).toBe(1);
    expect((html40.match(/class="label-card"/g) ?? []).length).toBe(40);

    fireEvent.click(a4_65Btn);
    fireEvent.click(screen.getByRole("button", { name: "65" }));
    fireEvent.click(screen.getByRole("button", { name: /طباعة مباشرة/ }));
    const html65 = state.silentPrint.mock.calls[1]?.[0] as string;
    expect((html65.match(/class="label-sheet"/g) ?? []).length).toBe(1);
    expect((html65.match(/class="label-card"/g) ?? []).length).toBe(65);

    fireEvent.click(thermalBtn);
    fireEvent.click(screen.getByRole("button", { name: "6" }));
    fireEvent.click(screen.getByRole("button", { name: /طباعة مباشرة/ }));
    const htmlThermal = state.silentPrint.mock.calls[2]?.[0] as string;
    expect(htmlThermal).not.toContain('class="label-sheet"');
    expect((htmlThermal.match(/class="label-card"/g) ?? []).length).toBe(6);
  });

  it("auto-fills existing product fields via visible_products when scanning a registered barcode in New Product mode", async () => {
    state.visibleProducts = [
      {
        id: "prod-existing",
        name: "سماعة بلوتوث أصلية",
        code: "ELC-0088",
        custom_barcode: "6281000000014",
        barcode: "628100123456",
        category_id: null,
        shelf: "رف C2",
        unit: "حبة",
        cost: 30,
        price: 55,
        price_special: 0,
        price_half: 0,
        price_wholesale: 0,
        price_bulk: 0,
        reorder_level: 0,
        reorder_qty: 0,
        warehouse_id: null,
        major_unit: null,
        pack_capacity: 0,
        description: null,
        model_no: null,
        image_url: null,
        supplier: null,
        attributes: {},
        branch_id: null,
        expiry_date: null,
        created_at: "",
        updated_at: "",
      },
    ];

    renderProductDialog();
    expect(screen.getByRole("heading", { name: "صنف جديد" })).toBeInTheDocument();

    sendF8Scan("628100123456");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "تعديل صنف" })).toBeInTheDocument();
    });
    expect(state.fromCalls).toContain("visible_products");
    expect(state.fromCalls).not.toContain("products");
    expect(screen.getByDisplayValue("سماعة بلوتوث أصلية")).toBeInTheDocument();
    expect(screen.getByDisplayValue("55")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ELC-0088")).toBeInTheDocument();
    expect(screen.getByDisplayValue("رف C2")).toBeInTheDocument();
    expect(state.info).toHaveBeenCalledWith(expect.stringContaining("سماعة بلوتوث أصلية"));

    // Reset back to blank new product form.
    fireEvent.click(screen.getByRole("button", { name: /صنف جديد/ }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "صنف جديد" })).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/اسم الصنف/)).toHaveValue("");
  });

  it("hides category create and edit buttons for cashier/purchases users without settings.manage", () => {
    state.authOverride = {
      can: () => false,
      canField: () => true,
      canPage: (page) => ["sales", "purchases", "inventory"].includes(page),
      canAction: (action) => ["sales.post", "purchases.post"].includes(action),
      roles: ["cashier"],
    };

    try {
      renderProductDialog({
        product: {
          id: "prod-cashier-1",
          name: "صنف للعرض",
          code: "ITM-0001",
          custom_barcode: null,
          barcode: null,
          category_id: "cat-1",
          shelf: null,
          unit: "حبة",
          cost: 10,
          price: 15,
          price_special: 0,
          price_half: 0,
          price_wholesale: 0,
          price_bulk: 0,
          reorder_level: 0,
          reorder_qty: 0,
          warehouse_id: null,
          major_unit: null,
          pack_capacity: 0,
          description: null,
          model_no: null,
          image_url: null,
          supplier: null,
          attributes: {},
          branch_id: null,
          expiry_date: null,
          created_at: "",
          updated_at: "",
        },
        categories: [{ id: "cat-1", name: "عام", prefix: "ITM", next_seq: 1, created_at: "" }],
      });

      expect(screen.getByText("القسم / الفئة")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /فئة جديدة/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /تعديل الفئة/ })).not.toBeInTheDocument();
    } finally {
      state.authOverride = null;
    }
  });

  it("hides category write buttons if user has settings.manage action without settings page permission", () => {
    state.authOverride = {
      can: () => false,
      canField: () => true,
      canPage: (page) => page !== "settings",
      canAction: (action) => action === "settings.manage",
      roles: ["storekeeper"],
    };

    try {
      renderProductDialog({
        categories: [{ id: "cat-1", name: "عام", prefix: "ITM", next_seq: 1, created_at: "" }],
      });

      expect(screen.queryByRole("button", { name: /فئة جديدة/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /تعديل الفئة/ })).not.toBeInTheDocument();
    } finally {
      state.authOverride = null;
    }
  });

  it("auto-selects the first warehouse when warehouses finish loading after dialog mount", async () => {
    const utils = renderProductDialog({ warehouses: [] });

    expect(screen.getByLabelText("المستودع الافتراضي")).toHaveTextContent("بدون");

    utils.rerender(
      <ProductDialog
        open
        onOpenChange={vi.fn()}
        product={null}
        categories={[]}
        warehouses={[
          {
            id: "wh-async-1",
            name: "مخزن البيت",
            branch_id: "00000000-0000-0000-0000-000000000001",
            created_at: "",
          },
        ]}
        units={[]}
        fields={[]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("المستودع الافتراضي")).toHaveTextContent("مخزن البيت");
    });
  });
});
