import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  canShelf: true,
  save: vi.fn(),
  post: vi.fn(),
  queue: vi.fn(),
  sharePdf: vi.fn(),
  shareImage: vi.fn(),
  customerRpc: vi.fn(),
  upsertCustomer: vi.fn(),
  reps: [{ id: "rep-1", name: "مندوب تجريبي" }],
  wallets: [{ id: "wallet-1", name: "محفظة تجريبية" }],
  products: [
    {
      id: "p1",
      name: "منتج <خطير>",
      code: "C1",
      unit: "حبة",
      price: 10,
      price_wholesale: 8,
      warehouse_id: "w1",
      shelf: "افتراضي",
    },
  ],
  warehouses: [
    { id: "w1", name: "الرئيسي" },
    { id: "w2", name: "الفرعي" },
  ],
  shelves: [
    { product_id: "p1", warehouse_id: "w1", shelf: "رف أ", quantity: 2 },
    { product_id: "p1", warehouse_id: "w2", shelf: "رف <ب>", quantity: 3 },
  ],
  units: [{ id: "unit-1", name: "نص شدة" }],
  rates: [{ currency_code: "YER", rate_to_yer: 1 }],
  customers: [],
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/SalesWorkspace", () => ({
  SalesDocumentHeader: ({ actions }: { actions: ReactNode }) => <>{actions}</>,
  SalesTotals: () => null,
}));
vi.mock("@/components/UnifiedSearchInput", () => ({
  UnifiedSearchInput: ({
    products,
    onSelectProduct,
  }: {
    products: { id: string }[];
    onSelectProduct: (product: { id: string }) => void;
  }) => (
    <button
      onClick={() => {
        const first = products[0];
        if (first) onSelectProduct(first);
      }}
    >
      أضف صنف
    </button>
  ),
}));
vi.mock("@/components/SaleLineWarehouse", () => ({
  SaleLineWarehouse: ({ onChange }: { onChange: (id: string) => void }) => (
    <button onClick={() => onChange("w2")}>اختر الفرعي</button>
  ),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixture.products,
    categories: [],
    warehouses: fixture.warehouses,
    shelfStock: fixture.shelves,
    units: fixture.units,
    exchangeRates: fixture.rates,
    qty: () => 10,
    reload: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("@/hooks/use-sales-customers", () => ({
  useSalesCustomers: () => ({
    customers: fixture.customers,
    offline: false,
    missingOffline: false,
    upsertCustomer: fixture.upsertCustomer,
  }),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u1" } },
    canAction: () => true,
    canField: (field: string) => field !== "shelf" || fixture.canShelf,
  }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/invoice-pdf", () => ({ shareInvoicePdf: fixture.sharePdf }));
vi.mock("@/lib/invoice-image", () => ({ shareInvoiceImage: fixture.shareImage }));
vi.mock("@/lib/sales-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sales-documents")>()),
  saveSaleDraft: fixture.save,
  postSaleDocument: fixture.post,
  queueNewSale: fixture.queue,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: fixture.customerRpc,
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () =>
          Promise.resolve({
            data:
              table === "sales_representatives"
                ? fixture.reps
                : table === "wallets_"
                  ? fixture.wallets
                  : [],
          }),
      };
      return query;
    },
  },
}));

import { Route } from "@/routes/sales/invoice";
const SalesInvoicePage = Route.options.component!;
import { SalePostingOutcomeUnknownError } from "@/lib/sales-documents";

async function addItem() {
  render(<SalesInvoicePage />);
  fireEvent.click(await screen.findByRole("button", { name: "أضف صنف" }));
  await screen.findByText("رف أ");
}

describe("invoice shelf preview", () => {
  beforeEach(() => {
    fixture.canShelf = true;
    fixture.save.mockReset().mockResolvedValue({ id: "sale-1", number: "42", paidAmount: 10 });
    fixture.post.mockReset().mockResolvedValue("posted");
    fixture.queue.mockReset().mockResolvedValue(undefined);
    fixture.sharePdf.mockReset().mockResolvedValue("downloaded");
    fixture.shareImage.mockReset().mockResolvedValue("downloaded");
    fixture.customerRpc
      .mockReset()
      .mockImplementation(async (_name, args) => ({ data: args._id, error: null }));
    fixture.upsertCustomer.mockReset();
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.hasPointerCapture = vi.fn(() => false);
    Element.prototype.setPointerCapture = vi.fn();
    Element.prototype.releasePointerCapture = vi.fn();
  });

  const confirmDetailedCashCustomer = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "تأكيد والترحيل كعميل نقدي" }));
  };

  it("blocks another detailed invoice while a posting outcome is unknown", async () => {
    const key = "sales-unconfirmed:v1:u1";
    localStorage.removeItem(key);
    fixture.post.mockRejectedValueOnce(
      new SalePostingOutcomeUnknownError("sale-1", new Error("queue failed")),
    );
    try {
      await addItem();
      fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
      await confirmDetailedCashCustomer();
      expect(await screen.findByRole("alert")).toHaveTextContent("sale-1");
      fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
      expect(fixture.save).toHaveBeenCalledTimes(1);
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });
  it.each([
    ["بطاقة", "card"],
    ["محفظة", "wallet"],
    ["محفظة تجريبية", "محفظة تجريبية"],
  ])("posts %s as a paid non-drawer allocation", async (label, method) => {
    await addItem();
    fireEvent.keyDown(screen.getByLabelText("شروط الدفع"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: label }));
    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    await confirmDetailedCashCustomer();
    await waitFor(() =>
      expect(fixture.post).toHaveBeenCalledWith(
        "sale-1",
        [
          {
            payment_method: method,
            amount: 10,
            ...(method === "محفظة تجريبية" ? { wallet_id: "wallet-1" } : {}),
          },
        ],
        "u1",
      ),
    );
    expect(fixture.save).toHaveBeenCalledWith(
      expect.objectContaining({ paymentMethod: method, onCredit: false, affectsDrawer: false }),
    );
  });

  it("recalculates the line discount when adding the same item and changing its price", async () => {
    await addItem();
    fireEvent.change(screen.getByLabelText("نسبة الخصم منتج <خطير>"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "أضف صنف" }));
    fireEvent.change(screen.getByLabelText("سعر الوحدة منتج <خطير>"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ مسودة" }));
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({
          lines: [expect.objectContaining({ quantity: 2, unitPriceYer: 20, lineDiscountYer: 10 })],
        }),
      ),
    );
  });

  it("saves the package price when changing tiers after selecting a sale unit", async () => {
    await addItem();
    fireEvent.keyDown(screen.getByLabelText("وحدة الصنف منتج <خطير>"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "نص شدة" }));
    fireEvent.keyDown(screen.getByLabelText("شريحة سعر الصنف منتج <خطير>"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "جملة" }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ مسودة" }));

    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({
          lines: [
            expect.objectContaining({
              unitName: "نص شدة",
              tier: "price_wholesale",
              unitPriceYer: 40,
            }),
          ],
        }),
      ),
    );
  });

  it("retains the selected representative in invoice notes", async () => {
    await addItem();
    fireEvent.keyDown(screen.getByLabelText("المندوب"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "مندوب تجريبي" }));
    fireEvent.change(screen.getByLabelText("رقم المرجع"), { target: { value: "PO-1" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ مسودة" }));
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({ notes: expect.stringContaining("المندوب: مندوب تجريبي") }),
      ),
    );
    expect(fixture.save.mock.calls[0]![0].notes).toContain("مرجع: PO-1");
  });

  it("includes the representative in a sale queued while offline", async () => {
    await addItem();
    fireEvent.keyDown(screen.getByLabelText("المندوب"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "مندوب تجريبي" }));
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
      await confirmDetailedCashCustomer();
      await waitFor(() =>
        expect(fixture.queue).toHaveBeenCalledWith(
          expect.objectContaining({ notes: expect.stringContaining("المندوب: مندوب تجريبي") }),
          1,
          "u1",
        ),
      );
      expect(fixture.save).not.toHaveBeenCalled();
    } finally {
      online.mockRestore();
    }
  });
  it("updates the shelf with the line warehouse and escapes it in print", async () => {
    await addItem();
    fireEvent.click(screen.getByRole("button", { name: "اختر الفرعي" }));
    expect(screen.getByText("رف <ب>")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "حفظ مسودة" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "طباعة الفاتورة" })).toBeEnabled(),
    );
    const write = vi.fn();
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
    fireEvent.click(screen.getByRole("button", { name: "طباعة الفاتورة" }));
    const printed = write.mock.calls[0]![0] as string;
    expect(printed).toContain('<th style="text-align:center">الرف</th>');
    expect(printed).toContain('<td style="text-align:right">الفرعي</td>');
    expect(printed).toContain("رف &lt;ب&gt;");
    expect(printed).toContain("منتج &lt;خطير&gt;");
    open.mockRestore();
  });
  it("shares the last posted invoice as files with the current shelf permission", async () => {
    await addItem();
    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    await confirmDetailedCashCustomer();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "آخر فاتورة PDF" })).toBeEnabled(),
    );
    fixture.shelves[0]!.shelf = "رف جديد";
    fireEvent.click(screen.getByRole("button", { name: "آخر فاتورة PDF" }));
    fixture.shelves[0]!.shelf = "رف أ";
    await waitFor(() =>
      expect(fixture.sharePdf).toHaveBeenCalledWith(
        expect.objectContaining({
          number: "42",
          showLocation: true,
          items: [expect.objectContaining({ location: "الرئيسي / رف أ" })],
        }),
      ),
    );
    fixture.canShelf = false;
    fireEvent.click(screen.getByRole("button", { name: "آخر فاتورة صورة" }));
    await waitFor(() =>
      expect(fixture.shareImage).toHaveBeenCalledWith(
        expect.objectContaining({
          showLocation: false,
          items: [expect.objectContaining({ location: null })],
        }),
      ),
    );
  });

  it("creates and selects a customer from the detailed invoice", async () => {
    render(<SalesInvoicePage />);
    fireEvent.click(screen.getByRole("button", { name: "عميل جديد" }));
    fireEvent.change(await screen.findByLabelText("اسم العميل"), {
      target: { value: "عميل جديد" },
    });
    fireEvent.change(screen.getByLabelText("رقم الهاتف"), { target: { value: "777123456" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
    await waitFor(() =>
      expect(fixture.upsertCustomer).toHaveBeenCalledWith(
        expect.objectContaining({ name: "عميل جديد" }),
      ),
    );
    expect(fixture.customerRpc).toHaveBeenCalledWith(
      "save_customer_offline",
      expect.objectContaining({ _name: "عميل جديد" }),
    );
  });

  it("omits the shelf column when the user lacks field permission", async () => {
    fixture.canShelf = false;
    render(<SalesInvoicePage />);
    fireEvent.click(await screen.findByRole("button", { name: "أضف صنف" }));
    const table = screen.getByRole("table");
    expect(within(table).queryByText("الرف")).not.toBeInTheDocument();
    expect(within(table).queryByText("رف أ")).not.toBeInTheDocument();
  });

  it("alerts and requires confirmation before posting as cash customer when no customer is selected, and cancels cleanly", async () => {
    await addItem();
    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));

    expect(await screen.findByText("تنبيه: لم يتم تحديد عميل")).toBeInTheDocument();
    expect(fixture.save).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "إلغاء وتحديد عميل" }));
    await waitFor(() =>
      expect(screen.queryByText("تنبيه: لم يتم تحديد عميل")).not.toBeInTheDocument(),
    );
    expect(fixture.save).not.toHaveBeenCalled();
    expect(fixture.post).not.toHaveBeenCalled();
    expect(screen.getByText("رف أ")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    await confirmDetailedCashCustomer();
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: null, customerName: "نقدي" }),
      ),
    );
    expect(fixture.post).toHaveBeenCalledTimes(1);
  });

  it("skips the cash-customer confirmation when a customer is manually selected", async () => {
    await addItem();
    fireEvent.click(screen.getByRole("button", { name: "عميل جديد" }));
    fireEvent.change(await screen.findByLabelText("اسم العميل"), {
      target: { value: "عميل محدد" },
    });
    fireEvent.change(screen.getByLabelText("رقم الهاتف"), { target: { value: "777123456" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
    await waitFor(() =>
      expect(fixture.upsertCustomer).toHaveBeenCalledWith(
        expect.objectContaining({ name: "عميل محدد" }),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    expect(screen.queryByText("تنبيه: لم يتم تحديد عميل")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({ customerName: "عميل محدد" }),
      ),
    );
    expect(fixture.post).toHaveBeenCalledTimes(1);
  });

  it("triggers post without printing when pressing F9", async () => {
    const open = vi.spyOn(window, "open");
    try {
      await addItem();
      expect(screen.getByRole("button", { name: "ترحيل بدون طباعة" })).toHaveAttribute(
        "aria-keyshortcuts",
        "F9",
      );
      fireEvent.keyDown(window, { key: "F9" });
      await confirmDetailedCashCustomer();
      await waitFor(() => expect(fixture.save).toHaveBeenCalledTimes(1));
      expect(fixture.post).toHaveBeenCalledTimes(1);
      expect(open).not.toHaveBeenCalled();
    } finally {
      open.mockRestore();
    }
  });
});
