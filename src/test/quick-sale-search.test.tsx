import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixtures = vi.hoisted(() => ({
  products: [
    {
      id: "milk",
      name: "علبة حليب",
      code: "A1",
      barcode: "111",
      custom_barcode: "99001",
      price: 100,
      unit: "حبة",
      shelf: "الافتراضي",
      warehouse_id: "w1",
    },
    {
      id: "milk2",
      name: "حليب كبير",
      code: "A2",
      barcode: "222",
      custom_barcode: null,
      price: 200,
      unit: "حبة",
    },
    {
      id: "rice",
      name: "أرز",
      code: "R1",
      barcode: "333",
      custom_barcode: null,
      price: 50,
      unit: "حبة",
    },
    {
      id: "empty",
      name: "سكر",
      code: "S1",
      barcode: "444",
      custom_barcode: null,
      price: 50,
      unit: "حبة",
    },
  ],
  errors: vi.fn(),
  warehouses: [{ id: "w1", name: "الرئيسي" }],
  shelves: [] as { product_id: string; warehouse_id: string; shelf: string; quantity: number }[],
  canShelf: true,
  canQuantity: true,
  userId: "test",
  save: vi.fn(),
  queue: vi.fn(),
  post: vi.fn(),
  sharePdf: vi.fn(),
  shareImage: vi.fn(),
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/SaleLineWarehouse", () => ({
  SaleLineWarehouse: ({
    productName,
    warehouseId,
    warehouses,
    onChange,
  }: {
    productName: string;
    warehouseId: string;
    warehouses: { id: string; name: string }[];
    onChange: (id: string) => void;
  }) => (
    <select
      aria-label={`مستودع ${productName}`}
      value={warehouseId}
      onChange={(event) => onChange(event.target.value)}
    >
      {warehouses.map((warehouse) => (
        <option key={warehouse.id} value={warehouse.id}>
          {warehouse.name}
        </option>
      ))}
    </select>
  ),
}));
vi.mock("@/components/SalesWorkspace", () => ({
  SalesDocumentHeader: ({ actions }: { actions: ReactNode }) => <>{actions}</>,
  SalesTotals: ({ total, tax }: { total: number; tax: number }) => (
    <div aria-label="ملخص الفاتورة">
      الإجمالي: {total.toFixed(2)}؛ الضريبة: {tax.toFixed(2)}
    </div>
  ),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixtures.products,
    warehouses: fixtures.warehouses,
    shelfStock: fixtures.shelves,
    exchangeRates: [{ currency_code: "YER", rate_to_yer: 1 }],
    reload: vi.fn().mockResolvedValue(undefined),
    qty: (id: string, warehouse?: string) =>
      id === "empty" ? 0 : warehouse === "priority" ? 1 : 10,
  }),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: fixtures.userId } },
    canAction: () => true,
    canField: (field: string) =>
      field === "shelf" ? fixtures.canShelf : field === "quantity" ? fixtures.canQuantity : true,
    canPage: () => true,
  }),
}));
vi.mock("sonner", () => ({ toast: { error: fixtures.errors, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/sales-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sales-documents")>()),
  saveSaleDraft: fixtures.save,
  queueNewSale: fixtures.queue,
  postSaleDocument: fixtures.post,
}));
vi.mock("@/lib/invoice-pdf", () => ({ shareInvoicePdf: fixtures.sharePdf }));
vi.mock("@/lib/invoice-image", () => ({ shareInvoiceImage: fixtures.shareImage }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const result = { data: table === "warehouses" ? [{ id: "w1", name: "الرئيسي" }] : [] };
      const query = { select: () => query, eq: () => query, order: () => Promise.resolve(result) };
      return query;
    },
  },
}));

import { Route } from "@/routes/sales/quick";
const QuickSalePage = Route.options.component!;
import { saleTotalYer, SalePostingOutcomeUnknownError } from "@/lib/sales-documents";

async function flushMountEffects() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function openPage() {
  render(<QuickSalePage />);
  await flushMountEffects();
  await waitFor(() => expect(screen.getByText("الرئيسي")).toBeInTheDocument());
  return screen.getByPlaceholderText(/ابحث بالاسم/i) as HTMLInputElement;
}

describe("quick sale product search", () => {
  beforeEach(() => {
    fixtures.userId = "test";
    fixtures.canShelf = true;
    fixtures.canQuantity = true;
    fixtures.shelves = [];
    fixtures.warehouses.splice(0, fixtures.warehouses.length, { id: "w1", name: "الرئيسي" });
    fixtures.errors.mockClear();
    fixtures.save.mockReset().mockResolvedValue({ id: "invoice-1", number: "42" });
    fixtures.post.mockReset().mockResolvedValue("posted");
    fixtures.sharePdf.mockReset().mockResolvedValue("downloaded");
    fixtures.shareImage.mockReset().mockResolvedValue("downloaded");
  });

  afterEach(async () => {
    await flushMountEffects();
    cleanup();
  });

  it("matches Arabic spelling and adds the only match with Enter", async () => {
    const search = await openPage();
    fireEvent.change(search, { target: { value: "علبه" } });
    expect(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByText("علبة حليب"),
    ).toBeInTheDocument();
    fireEvent.keyDown(search, { key: "Enter" });
    expect(within(screen.getByLabelText("أصناف البيع")).getByText("علبة حليب")).toBeInTheDocument();
    expect(search.value).toBe("");
  });

  it("adds an exact custom barcode and clears the controlled search", async () => {
    const search = await openPage();
    fireEvent.change(search, { target: { value: "99001" } });
    expect(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByText("علبة حليب"),
    ).toBeInTheDocument();
    fireEvent.keyDown(search, { key: "Enter" });
    expect(within(screen.getByLabelText("أصناف البيع")).getByText("علبة حليب")).toBeInTheDocument();
    expect(search.value).toBe("");
  });

  it("focuses the received amount after scans and accepts a prefixed second scan without changing the amount", async () => {
    await openPage();
    const barcode = screen.getByPlaceholderText(/ابحث بالاسم/i) as HTMLInputElement;
    fireEvent.change(barcode, { target: { value: "111" } });
    fireEvent.keyDown(barcode, { key: "Enter" });
    const received = screen.getByLabelText("المبلغ المستلم / ر.ي") as HTMLInputElement;
    await waitFor(() => expect(received).toHaveFocus());
    fireEvent.change(received, { target: { value: "500" } });
    fireEvent.keyDown(received, { key: "F8" });
    for (const key of "333") fireEvent.keyDown(received, { key });
    fireEvent.keyDown(received, { key: "Enter" });
    expect(within(screen.getByLabelText("أصناف البيع")).getByText("أرز")).toBeInTheDocument();
    expect(received.value).toBe("500");
    await waitFor(() => expect(received).toHaveFocus());
    fireEvent.keyDown(received, { key: "Enter" });
    expect(received.value).toBe("500");
    await waitFor(() => expect(fixtures.post).toHaveBeenCalledTimes(1));
    await screen.findByRole("link", { name: /مشاركة الفاتورة #42/ });
  });

  it.each([false, true])(
    "posts on Enter with the received cash amount (manual tender: %s)",
    async (manual) => {
      const search = await openPage();
      fireEvent.change(search, { target: { value: "111" } });
      fireEvent.keyDown(search, { key: "Enter" });
      const received = screen.getByLabelText("المبلغ المستلم / ر.ي");
      if (manual) fireEvent.change(received, { target: { value: "500" } });
      if (manual) expect(screen.getByText("الزيادة النقدية كدخل إضافي")).toBeInTheDocument();
      fireEvent.keyDown(received, { key: "Enter" });
      await waitFor(() => expect(fixtures.post).toHaveBeenCalledTimes(1));
      const draft = fixtures.save.mock.calls[0]?.[0];
      expect(draft.receivedAmountYer).toBe(manual ? 500 : saleTotalYer(draft.lines));
      await flushMountEffects();
    },
  );

  it("offers service entry directly in the sale screen", async () => {
    await openPage();
    expect(screen.getByRole("button", { name: "تسجيل عمل أو خدمة" })).toBeEnabled();
  });

  it("passes electronic excess to the payment allocation", async () => {
    fixtures.save.mockResolvedValue({ id: "invoice-1", number: "42", paidAmount: 120 });
    const search = await openPage();
    fireEvent.change(search, { target: { value: "111" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "بطاقة" }));
    const received = screen.getByLabelText("المبلغ المستلم / ر.ي");
    fireEvent.change(received, { target: { value: "120" } });
    expect(screen.getByText("الزيادة كدخل إضافي")).toBeInTheDocument();
    fireEvent.keyDown(received, { key: "Enter" });
    await waitFor(() =>
      expect(fixtures.post).toHaveBeenCalledWith(
        "invoice-1",
        [{ amount: 120, payment_method: "card" }],
        "test",
      ),
    );
    expect(fixtures.save).toHaveBeenCalledWith(
      expect.objectContaining({ receivedAmountYer: 120, affectsDrawer: false }),
    );
    await flushMountEffects();
  });

  it("does not add an ambiguous result or clear the query", async () => {
    const search = await openPage();
    fireEvent.change(search, { target: { value: "حليب" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(fixtures.errors).toHaveBeenCalledWith("اختر صنفاً من النتائج");
    expect(
      within(screen.getByLabelText("أصناف البيع")).getByText("لا توجد أصناف في الفاتورة"),
    ).toBeInTheDocument();
    expect(search.value).toBe("حليب");
  });

  it("retains the query when stock prevents adding and preserves exact barcode scanning", async () => {
    const search = await openPage();
    fireEvent.change(search, { target: { value: "سكر" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(fixtures.errors).toHaveBeenCalledWith("غير متوفر في المخزن المحدد: سكر");
    expect(search.value).toBe("سكر");
    const barcode = screen.getByPlaceholderText(/ابحث بالاسم/i) as HTMLInputElement;
    fireEvent.change(barcode, { target: { value: "444" } });
    fireEvent.keyDown(barcode, { key: "Enter" });
    expect(barcode.value).toBe("");
    fireEvent.change(barcode, { target: { value: "333" } });
    fireEvent.keyDown(barcode, { key: "Enter" });
    expect(within(screen.getByLabelText("أصناف البيع")).getByText("أرز")).toBeInTheDocument();
    expect(barcode.value).toBe("");
  });

  it("shows available matches before unavailable matches while exact barcodes still identify the correct item", async () => {
    const items = fixtures.products;
    const unavailable = items.pop()!;
    items.unshift(unavailable);
    try {
      await openPage();
      const results = within(screen.getByLabelText("نتائج بحث الأصناف"));
      const names = results.getAllByRole("button").map((button) => button.textContent);
      expect(names.at(-1)).toContain("سكر");
      fireEvent.change(screen.getByPlaceholderText(/ابحث بالاسم/i), { target: { value: "444" } });
      fireEvent.keyDown(screen.getByPlaceholderText(/ابحث بالاسم/i), { key: "Enter" });
      expect(fixtures.errors).toHaveBeenCalledWith("غير متوفر في المخزن المحدد: سكر");
      expect(
        within(screen.getByLabelText("أصناف البيع")).queryByText("سكر"),
      ).not.toBeInTheDocument();
    } finally {
      items.shift();
      items.push(unavailable);
    }
  });

  it("finds an item by code in the product dialog and adds it with Enter", async () => {
    await openPage();
    fireEvent.click(screen.getAllByRole("button", { name: "اختيار صنف" })[0]!);
    const dialog = await screen.findByRole("dialog");
    const search = within(dialog).getByPlaceholderText("بحث...");
    fireEvent.change(search, { target: { value: "R1" } });
    expect(within(dialog).getByText("أرز")).toBeInTheDocument();
    fireEvent.keyDown(search, { key: "Enter" });
    expect(within(screen.getByLabelText("أصناف البيع")).getByText("أرز")).toBeInTheDocument();
  });
});

import { SaleWarehouseSettings } from "@/components/SaleWarehouseSettings";

describe("quick sale checkout", () => {
  beforeEach(() => {
    fixtures.userId = "test";
    fixtures.canShelf = true;
    fixtures.canQuantity = true;
    fixtures.shelves = [];
    fixtures.warehouses.splice(0, fixtures.warehouses.length, { id: "w1", name: "الرئيسي" });
    fixtures.errors.mockClear();
    fixtures.save.mockReset().mockResolvedValue({ id: "invoice-1", number: "42" });
    fixtures.post.mockReset().mockResolvedValue("posted");
    fixtures.sharePdf.mockReset().mockResolvedValue("downloaded");
    fixtures.shareImage.mockReset().mockResolvedValue("downloaded");
  });

  afterEach(async () => {
    await flushMountEffects();
    cleanup();
  });

  it("uses the saved priority, switches when its balance is reserved, and preserves a manual line override", async () => {
    const key = "sale-warehouse-preference:v1:test";
    fixtures.warehouses.push({ id: "priority", name: "الأولوية" }, { id: "manual", name: "يدوي" });
    try {
      render(
        <>
          <SaleWarehouseSettings owner="test" warehouses={fixtures.warehouses} />
          <QuickSalePage />
        </>,
      );
      await flushMountEffects();
      fireEvent.click(screen.getByRole("button", { name: "رفع أولوية الأولوية" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "اختيار المستودع تلقائيًا حسب الرصيد" }));
      const product = within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
        name: /علبة حليب/,
      });
      fireEvent.click(product);
      fireEvent.click(product);
      const selectors = screen.getAllByLabelText("مستودع علبة حليب");
      expect(selectors.map((select) => (select as HTMLSelectElement).value)).toEqual([
        "priority",
        "w1",
      ]);
      fireEvent.change(selectors[1]!, { target: { value: "manual" } });
      fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      await waitFor(() =>
        expect(fixtures.save).toHaveBeenCalledWith(
          expect.objectContaining({
            lines: [
              expect.objectContaining({ productId: "milk", warehouseId: "priority", quantity: 1 }),
              expect.objectContaining({ productId: "milk", warehouseId: "manual", quantity: 1 }),
            ],
          }),
        ),
      );
      await flushMountEffects();
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });

  it("keeps manual selection when the account cannot read quantities", async () => {
    const key = "sale-warehouse-preference:v1:test";
    fixtures.canQuantity = false;
    fixtures.warehouses.push({ id: "priority", name: "الأولوية" });
    localStorage.setItem(key, JSON.stringify({ automatic: true, priority: ["priority"] }));
    try {
      render(<QuickSalePage />);
      await flushMountEffects();
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /علبة حليب/,
        }),
      );
      expect(screen.getByLabelText("مستودع علبة حليب")).toHaveValue("w1");
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });

  it("does not post a saved draft after the active account changes", async () => {
    let finish!: (value: { id: string; number: string }) => void;
    fixtures.save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const page = render(<QuickSalePage />);
    await flushMountEffects();
    await screen.findByText("الرئيسي");
    fireEvent.click(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /علبة حليب/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
    fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
    await waitFor(() => expect(fixtures.save).toHaveBeenCalledTimes(1));
    fixtures.userId = "other-user";
    page.rerender(<QuickSalePage />);
    expect(
      within(screen.getByLabelText("أصناف البيع")).getByText("لا توجد أصناف في الفاتورة"),
    ).toBeInTheDocument();
    await act(async () => finish({ id: "invoice-1", number: "42" }));
    expect(fixtures.post).not.toHaveBeenCalled();
  });

  it("records an uncertain outcome for the original account after switching users", async () => {
    let fail!: (error: Error) => void;
    fixtures.post.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    );
    const key = "sales-unconfirmed:v1:test";
    localStorage.removeItem(key);
    try {
      const page = render(<QuickSalePage />);
      await flushMountEffects();
      await screen.findByText("الرئيسي");
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /علبة حليب/,
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      await waitFor(() => expect(fixtures.post).toHaveBeenCalledTimes(1));
      fixtures.userId = "other-user";
      page.rerender(<QuickSalePage />);
      await flushMountEffects();
      await act(async () => {
        fail(new SalePostingOutcomeUnknownError("invoice-1", new Error("queue failed")));
      });
      await waitFor(() => expect(localStorage.getItem(key)).toContain("invoice-1"));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      fixtures.userId = "test";
      page.rerender(<QuickSalePage />);
      await flushMountEffects();
      expect(await screen.findByRole("alert")).toHaveTextContent("invoice-1");
    } finally {
      cleanup();
      localStorage.removeItem(key);
      fixtures.userId = "test";
    }
  });

  it("keeps an uncertain outcome after leaving the sales screen", async () => {
    let fail!: (error: Error) => void;
    fixtures.post.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    );
    const key = "sales-unconfirmed:v1:test";
    localStorage.removeItem(key);
    try {
      const page = render(<QuickSalePage />);
      await flushMountEffects();
      await screen.findByText("الرئيسي");
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /علبة حليب/,
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      await waitFor(() => expect(fixtures.post).toHaveBeenCalledTimes(1));
      page.unmount();
      await act(async () => {
        fail(new SalePostingOutcomeUnknownError("invoice-1", new Error("queue failed")));
      });
      await waitFor(() => expect(localStorage.getItem(key)).toContain("invoice-1"));
      render(<QuickSalePage />);
      await flushMountEffects();
      expect(await screen.findByRole("alert")).toHaveTextContent("invoice-1");
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });

  it("retains an uncertain invoice warning and blocks another sale until acknowledged", async () => {
    const key = "sales-unconfirmed:v1:test";
    localStorage.removeItem(key);
    fixtures.post.mockRejectedValueOnce(
      new SalePostingOutcomeUnknownError("invoice-1", new Error("queue failed")),
    );
    try {
      await openPage();
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /علبة حليب/,
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("invoice-1");
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      expect(fixtures.save).toHaveBeenCalledTimes(1);
      cleanup();
      render(<QuickSalePage />);
      await flushMountEffects();
      expect(screen.getByRole("alert")).toHaveTextContent("invoice-1");
      fireEvent.click(screen.getByRole("button", { name: "تحققت من حالة الفاتورة" }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });

  it("preserves a fixed discount on a restored line when quantity changes", async () => {
    const key = "held:v1:quick:test";
    localStorage.setItem(
      key,
      JSON.stringify([
        {
          id: "held-fixed",
          createdAt: "2026-12-15T00:00:00Z",
          customer: null,
          total: 90,
          taxEnabled: false,
          taxRate: 0,
          discountMode: "percent",
          invoiceDiscountPct: 0,
          invoiceDiscountYER: 0,
          notes: "",
          referenceNo: "",
          cart: [
            {
              id: "line-1",
              product: { id: "milk" },
              qty: 1,
              price: 100,
              tier: "price",
              warehouseId: "w1",
              unitName: "حبة",
              lineDiscountPct: 0,
              lineDiscountYER: 10,
              note: "",
            },
          ],
        },
      ]),
    );
    try {
      await openPage();
      fireEvent.click(screen.getByRole("button", { name: "الفواتير المعلقة (1)" }));
      fireEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", { name: "استرجاع" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "زيادة كمية علبة حليب" }));
      expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 190.00");
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });

  it("recalculates a restored line discount after repeated scans and quantity buttons", async () => {
    const key = "held:v1:quick:test";
    localStorage.setItem(
      key,
      JSON.stringify([
        {
          id: "held-discount",
          createdAt: "2026-12-15T00:00:00Z",
          customer: null,
          total: 90,
          taxEnabled: false,
          taxRate: 0,
          discountMode: "percent",
          invoiceDiscountPct: 0,
          invoiceDiscountYER: 0,
          notes: "",
          referenceNo: "",
          cart: [
            {
              id: "line-1",
              product: { id: "milk" },
              qty: 1,
              price: 100,
              tier: "price",
              warehouseId: "w1",
              unitName: "حبة",
              lineDiscountPct: 10,
              lineDiscountYER: 10,
              note: "",
            },
          ],
        },
      ]),
    );
    try {
      await openPage();
      fireEvent.click(screen.getByRole("button", { name: "الفواتير المعلقة (1)" }));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "استرجاع" }));
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /علبة حليب/,
        }),
      );
      expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 180.00");
      fireEvent.click(screen.getByRole("button", { name: "زيادة كمية علبة حليب" }));
      expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 270.00");
      fireEvent.click(screen.getByRole("button", { name: "تقليل كمية علبة حليب" }));
      fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      await waitFor(() =>
        expect(fixtures.save).toHaveBeenCalledWith(
          expect.objectContaining({
            lines: [expect.objectContaining({ quantity: 2, lineDiscountYer: 20 })],
          }),
        ),
      );
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });

  it("prints the selected location safely and reevaluates permissions when sharing PDF", async () => {
    fixtures.warehouses.push({ id: "w2", name: "الفرعي" });
    fixtures.shelves = [{ product_id: "milk", warehouse_id: "w2", shelf: "رف <ب>", quantity: 3 }];
    await openPage();
    fireEvent.click(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /علبة حليب/ }),
    );
    fireEvent.change(screen.getByLabelText("مستودع علبة حليب"), { target: { value: "w2" } });
    fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
    const write = vi.fn();
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
    fireEvent.click(screen.getByRole("button", { name: "إتمام البيع وطباعة" }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(write.mock.calls[0]![0]).toContain("الفرعي / رف &lt;ب&gt;");
    const share = screen.getByRole("button", { name: "مشاركة أو تنزيل الفاتورة PDF" });
    fireEvent.click(share);
    await waitFor(() => expect(fixtures.sharePdf).toHaveBeenCalledTimes(1));
    expect(fixtures.sharePdf.mock.calls[0]![0]).toEqual(
      expect.objectContaining({
        showLocation: true,
        items: [expect.objectContaining({ location: "الفرعي / رف <ب>" })],
      }),
    );
    fixtures.canQuantity = false;
    fireEvent.click(share);
    await waitFor(() => expect(fixtures.sharePdf).toHaveBeenCalledTimes(2));
    expect(fixtures.sharePdf.mock.calls[1]![0].items[0].location).toBe("الفرعي / —");
    fixtures.canShelf = false;
    fireEvent.click(screen.getByRole("button", { name: "مشاركة أو تنزيل الفاتورة صورة" }));
    await waitFor(() =>
      expect(fixtures.shareImage).toHaveBeenCalledWith(
        expect.objectContaining({
          showLocation: false,
          items: [expect.objectContaining({ location: null })],
        }),
      ),
    );
    fireEvent.click(share);
    await waitFor(() => expect(fixtures.sharePdf).toHaveBeenCalledTimes(3));
    expect(fixtures.sharePdf.mock.calls[2]![0]).toEqual(
      expect.objectContaining({
        showLocation: false,
        items: [expect.objectContaining({ location: null })],
      }),
    );
    open.mockRestore();
  });

  it("saves the selected warehouse independently for each line of the same product", async () => {
    fixtures.warehouses.push({ id: "w2", name: "الفرعي" });
    await openPage();
    const result = () =>
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /علبة حليب/ });
    fireEvent.click(result());
    fireEvent.change(screen.getByLabelText("مستودع علبة حليب"), { target: { value: "w2" } });
    fireEvent.click(result());
    expect(screen.getAllByLabelText("مستودع علبة حليب")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
    fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
    await waitFor(() => expect(fixtures.save).toHaveBeenCalledTimes(1));
    expect(fixtures.save.mock.calls[0]![0].lines).toEqual([
      expect.objectContaining({ productId: "milk", warehouseId: "w2", quantity: 1 }),
      expect.objectContaining({ productId: "milk", warehouseId: "w1", quantity: 1 }),
    ]);
    await flushMountEffects();
  });

  it("defaults to no tax, posts without printing, then offers the invoice on WhatsApp", async () => {
    await openPage();
    expect(screen.getByRole("checkbox", { name: "إضافة ضريبة اختيارية" })).not.toBeChecked();
    expect(screen.queryByLabelText("نسبة الضريبة (%)")).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /علبة حليب/ }),
    );
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent(
      "الإجمالي: 100.00؛ الضريبة: 0.00",
    );
    fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
    const link = await screen.findByRole("link", { name: /مشاركة الفاتورة #42 عبر واتساب/ });
    expect(open).not.toHaveBeenCalled();
    expect(fixtures.post).toHaveBeenCalledWith("invoice-1", undefined, "test");
    const input = fixtures.save.mock.calls[0]![0];
    expect(input.headerTaxYer).toBe(0);
    expect(saleTotalYer(input.lines, input.headerDiscountYer, input.headerTaxYer)).toBe(100);
    const url = new URL(link.getAttribute("href")!);
    expect(url.origin).toBe("https://wa.me");
    expect(url.searchParams.get("text")).toContain("علبة حليب × 1 = 100.00 ر.ي");
    expect(url.searchParams.get("text")).toContain("الإجمالي: 100.00 ر.ي");
    fireEvent.click(screen.getByRole("button", { name: "مشاركة أو تنزيل الفاتورة PDF" }));
    await waitFor(() =>
      expect(fixtures.sharePdf).toHaveBeenCalledWith(
        expect.objectContaining({
          number: "42",
          total: 100,
          items: [expect.objectContaining({ name: "علبة حليب", quantity: 1, total: 100 })],
        }),
      ),
    );
    open.mockRestore();
  });

  it("calculates optional tax once after discount, updates quantities and resets after posting", async () => {
    await openPage();
    fireEvent.click(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /علبة حليب/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "زيادة كمية علبة حليب" }));
    fireEvent.change(screen.getByLabelText("خصم على الفاتورة"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "إضافة ضريبة اختيارية" }));
    fireEvent.change(screen.getByLabelText("نسبة الضريبة (%)"), { target: { value: "15" } });
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent(
      "الإجمالي: 207.00؛ الضريبة: 27.00",
    );
    fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
    fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
    await screen.findByRole("link", { name: /مشاركة الفاتورة #42/ });
    const input = fixtures.save.mock.calls[0]![0];
    expect(input.headerDiscountYer).toBe(20);
    expect(input.headerTaxYer).toBe(27);
    expect(input.lines[0].lineTaxYer).toBeUndefined();
    expect(saleTotalYer(input.lines, input.headerDiscountYer, input.headerTaxYer)).toBe(207);
    expect(screen.getByRole("checkbox", { name: "إضافة ضريبة اختيارية" })).not.toBeChecked();
  });

  it("does not offer an unposted queued invoice for sharing", async () => {
    fixtures.post.mockResolvedValue("queued");
    await openPage();
    fireEvent.click(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /أرز/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
    fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
    await waitFor(() => expect(fixtures.post).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "مشاركة الفاتورة عبر واتساب" })).toBeDisabled();
  });

  it("retains the cart and explains a failed offline draft", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    fixtures.queue.mockRejectedValueOnce(new Error("تعذّر الحفظ على الجهاز"));
    try {
      await openPage();
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /أرز/ }),
      );
      fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      await waitFor(() => expect(fixtures.errors).toHaveBeenCalledWith("تعذّر الحفظ على الجهاز"));
      expect(within(screen.getByLabelText("أصناف البيع")).getByText("أرز")).toBeInTheDocument();
      expect(fixtures.post).not.toHaveBeenCalled();
    } finally {
      online.mockRestore();
    }
  });

  it("retains the full received cash amount in an offline sale", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    fixtures.queue.mockReset().mockResolvedValue(undefined);
    try {
      await openPage();
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /علبة حليب/,
        }),
      );
      fireEvent.change(screen.getByLabelText("المبلغ المستلم / ر.ي"), { target: { value: "120" } });
      fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
      await waitFor(() =>
        expect(fixtures.queue).toHaveBeenCalledWith(
          expect.objectContaining({ receivedAmountYer: 120 }),
          1,
          "test",
        ),
      );
      expect(fixtures.save).not.toHaveBeenCalled();
    } finally {
      online.mockRestore();
    }
  });

  it("omits excess cash from the customer's printed receipt", async () => {
    const write = vi.fn();
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
    try {
      await openPage();
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /علبة حليب/,
        }),
      );
      fireEvent.change(screen.getByLabelText("المبلغ المستلم / ر.ي"), { target: { value: "120" } });
      fireEvent.click(screen.getByRole("button", { name: "إتمام البيع وطباعة" }));
      await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
      expect(write.mock.calls[0]![0]).toContain(
        '<span>المدفوع للفاتورة</span><span class="num">100.00</span>',
      );
      expect(write.mock.calls[0]![0]).not.toContain(
        '<span>المدفوع للفاتورة</span><span class="num">120.00</span>',
      );
    } finally {
      open.mockRestore();
    }
  });

  it("restores an explicitly taxed held invoice without applying tax to a new one", async () => {
    await openPage();
    fireEvent.click(
      within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", { name: /علبة حليب/ }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "إضافة ضريبة اختيارية" }));
    fireEvent.change(screen.getByLabelText("نسبة الضريبة (%)"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "تعليق الفاتورة" }));
    expect(screen.getByRole("checkbox", { name: "إضافة ضريبة اختيارية" })).not.toBeChecked();
    cleanup();
    render(<QuickSalePage />);
    await flushMountEffects();
    fireEvent.click(screen.getByRole("button", { name: "الفواتير المعلقة (1)" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "استرجاع" }));
    expect(screen.getByRole("checkbox", { name: "إضافة ضريبة اختيارية" })).toBeChecked();
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent(
      "الإجمالي: 115.00؛ الضريبة: 15.00",
    );
  });

  it("escapes product names in the printable receipt", async () => {
    const product = fixtures.products[0]!;
    const original = product.name;
    product.name = "حليب <script>alert(1)</script>";
    const write = vi.fn();
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
    try {
      await openPage();
      fireEvent.click(
        within(screen.getByLabelText("نتائج بحث الأصناف")).getByRole("button", {
          name: /alert\(1\)/,
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "المبلغ كاملًا" }));
      fireEvent.click(screen.getByRole("button", { name: "إتمام البيع وطباعة" }));
      await waitFor(() => expect(write).toHaveBeenCalled());
      const receipt = write.mock.calls[0]![0] as string;
      expect(receipt).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
      expect(receipt).not.toContain("<script>alert(1)</script>");
    } finally {
      product.name = original;
      open.mockRestore();
    }
  });

  it("posts without printing when pressing F9", async () => {
    const open = vi.spyOn(window, "open");
    try {
      const search = await openPage();
      expect(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" })).toHaveAttribute(
        "aria-keyshortcuts",
        "F9",
      );
      fireEvent.change(search, { target: { value: "111" } });
      fireEvent.keyDown(search, { key: "Enter" });
      const received = screen.getByLabelText("المبلغ المستلم / ر.ي");
      fireEvent.keyDown(received, { key: "F9" });
      await waitFor(() => expect(fixtures.post).toHaveBeenCalledTimes(1));
      expect(fixtures.save).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: null, customerName: "نقدي" }),
      );
      expect(open).not.toHaveBeenCalled();
      await flushMountEffects();
    } finally {
      open.mockRestore();
    }
  });
});
