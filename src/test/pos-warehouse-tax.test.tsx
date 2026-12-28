import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  save: vi.fn(),
  post: vi.fn(),
  queue: vi.fn(),
  customerRpc: vi.fn(),
  upsertCustomer: vi.fn(),
  sharePdf: vi.fn(),
  shareImage: vi.fn(),
  errors: vi.fn(),
  canShelf: true,
  products: [
    {
      id: "milk",
      name: "حليب",
      code: "M1",
      barcode: "111",
      unit: "حبة",
      price: 100,
      shelf: "أ",
      warehouse_id: "w1",
      category_id: null,
    },
    {
      id: "rice",
      name: "أرز",
      code: "R1",
      barcode: "222",
      unit: "حبة",
      price: 50,
      shelf: null,
      warehouse_id: "w2",
      category_id: null,
    },
  ],
  warehouses: [
    { id: "w1", name: "الرئيسي" },
    { id: "w2", name: "الفرعي" },
  ],
  shelves: [
    { product_id: "milk", warehouse_id: "w1", shelf: "أ", quantity: 10 },
    { product_id: "rice", warehouse_id: "w2", shelf: "رف <ب>", quantity: 10 },
  ],
  categories: [],
  rates: [{ currency_code: "YER", rate_to_yer: 1 }],
  customers: [],
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/SalesWorkspace", () => ({
  SalesDocumentHeader: ({ actions }: { actions: ReactNode }) => <>{actions}</>,
}));
vi.mock("@/components/BarcodeScanner", () => ({ BarcodeScanner: () => null }));
vi.mock("@/components/SaleLineWarehouse", () => ({ SaleLineWarehouse: () => null }));
vi.mock("@/hooks/use-held-carts", () => ({ useHeldCarts: () => [[], vi.fn(() => true)] }));
vi.mock("@/hooks/use-ui-theme", () => ({ useUiTheme: () => ({ setting: null }) }));
vi.mock("@/hooks/use-sales-customers", () => ({
  useSalesCustomers: () => ({
    customers: fixture.customers,
    offline: false,
    missingOffline: false,
    upsertCustomer: fixture.upsertCustomer,
  }),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixture.products,
    warehouses: fixture.warehouses,
    shelfStock: fixture.shelves,
    categories: fixture.categories,
    exchangeRates: fixture.rates,
    settings: null,
    loading: false,
    qty: (id: string, warehouseId: string) => (id === "rice" && warehouseId === "w1" ? 0 : 10),
  }),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user", email: "user@example.invalid" } },
    canAction: () => true,
    canPage: () => true,
    canField: (field: string) => field !== "shelf" || fixture.canShelf,
  }),
}));
vi.mock("sonner", () => ({ toast: { error: fixture.errors, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/invoice-pdf", () => ({ shareInvoicePdf: fixture.sharePdf }));
vi.mock("@/lib/invoice-image", () => ({ shareInvoiceImage: fixture.shareImage }));
vi.mock("@/lib/sales-documents", async (original) => ({
  ...(await original<typeof import("@/lib/sales-documents")>()),
  saveSaleDraft: fixture.save,
  postSaleDocument: fixture.post,
  queueNewSale: fixture.queue,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: fixture.customerRpc,
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => Promise.resolve({ data: [] }),
      };
      return query;
    },
  },
}));

import { Route } from "@/routes/sales/pos";
const POSPage = Route.options.component!;
import { saleTotalYer, SalePostingOutcomeUnknownError } from "@/lib/sales-documents";

describe("POS warehouse selection and tax", () => {
  beforeEach(() => {
    fixture.canShelf = true;
    fixture.errors.mockClear();
    fixture.save.mockReset().mockResolvedValue({ id: "sale-1", number: "42" });
    fixture.post.mockReset().mockResolvedValue("posted");
    fixture.queue.mockReset().mockResolvedValue(undefined);
    fixture.upsertCustomer.mockReset();
    fixture.sharePdf.mockReset().mockResolvedValue("downloaded");
    fixture.shareImage.mockReset().mockResolvedValue("downloaded");
    fixture.customerRpc
      .mockReset()
      .mockImplementation(async (_name, args) => ({ data: args._id, error: null }));
    vi.stubGlobal("PointerEvent", MouseEvent);
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.hasPointerCapture = vi.fn(() => false);
    Element.prototype.setPointerCapture = vi.fn();
    Element.prototype.releasePointerCapture = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function renderPos() {
    render(<POSPage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("offers service entry directly in the sale screen", async () => {
    await renderPos();
    expect(screen.getByRole("button", { name: "تسجيل عمل أو خدمة" })).toBeEnabled();
  });

  it("posts the full invoice total on Enter with no amount entered as automatic Cash Customer without prompting", async () => {
    await renderPos();
    expect(screen.getByText("عميل نقدي")).toBeInTheDocument();
    expect(screen.getByText("(تلقائي)")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: /حليب/ }));
    const amount = screen.getByLabelText("المبلغ المستلم");
    expect(amount).toHaveValue(null);
    fireEvent.keyDown(amount, { key: "Enter" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentMethod: "cash",
          receivedAmountYer: 100,
          customerId: null,
          customerName: "نقدي",
        }),
      ),
    );
    expect(fixture.post).toHaveBeenCalledTimes(1);
  });

  it("shows and posts excess cash as additional income", async () => {
    await renderPos();
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: /حليب/ }));
    fireEvent.change(screen.getByLabelText("المبلغ المستلم"), { target: { value: "120" } });
    expect(screen.getByText(/الزيادة النقدية كدخل إضافي: 20.00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentMethod: "cash",
          receivedAmountYer: 120,
        }),
      ),
    );
    expect(fixture.post).toHaveBeenCalledTimes(1);
  });

  it("blocks a duplicate POS sale when its posting outcome is unknown", async () => {
    const key = "sales-unconfirmed:v1:user";
    localStorage.removeItem(key);
    fixture.post.mockRejectedValueOnce(
      new SalePostingOutcomeUnknownError("sale-1", new Error("queue failed")),
    );
    try {
      await renderPos();
      fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: /حليب/ }));
      fireEvent.change(screen.getByLabelText("المبلغ المستلم"), { target: { value: "100" } });
      fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("sale-1");
      fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
      expect(fixture.save).toHaveBeenCalledTimes(1);
    } finally {
      cleanup();
      localStorage.removeItem(key);
    }
  });

  it("opens the new customer form and selects the confirmed customer", async () => {
    await renderPos();
    fireEvent.click(screen.getByRole("button", { name: "اختر عميل (F1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "عميل جديد" }));
    fireEvent.change(await screen.findByLabelText("اسم العميل"), {
      target: { value: "عميل تجريبي" },
    });
    fireEvent.change(screen.getByLabelText("رقم الهاتف"), { target: { value: "777123456" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ العميل" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "عميل تجريبي" })).toBeInTheDocument(),
    );
    expect(fixture.customerRpc).toHaveBeenCalledWith(
      "save_customer_offline",
      expect.objectContaining({ _name: "عميل تجريبي" }),
    );
    expect(fixture.upsertCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ name: "عميل تجريبي" }),
    );
  });

  it("focuses the amount after a scan and accepts another prefixed scan", async () => {
    await renderPos();
    const barcode = screen.getByPlaceholderText(/ابحث بالاسم/);
    fireEvent.change(barcode, { target: { value: "111" } });
    fireEvent.keyDown(barcode, { key: "Enter" });
    const received = screen.getByLabelText("المبلغ المستلم");
    await waitFor(() => expect(received).toHaveFocus());
    fireEvent.change(received, { target: { value: "500" } });
    fireEvent.keyDown(received, { key: "F8" });
    for (const key of "111") fireEvent.keyDown(received, { key });
    fireEvent.keyDown(received, { key: "Enter" });
    expect((received as HTMLInputElement).value).toBe("500");
    expect(screen.getAllByText("200.00 ر.ي").length).toBeGreaterThanOrEqual(1);
  });

  it("keeps existing line warehouses, recalculates tax, and prints the chosen shelves", async () => {
    const write = vi.fn();
    vi.spyOn(window, "open").mockReturnValue({
      document: { write, close: vi.fn() },
    } as unknown as Window);
    await renderPos();
    const productList = screen.getByRole("list");
    fireEvent.click(within(productList).getByRole("button", { name: /حليب/ }));
    fireEvent.change(screen.getByLabelText("ضريبة (%)"), { target: { value: "10" } });
    fireEvent.click(within(productList).getByRole("button", { name: /حليب/ }));
    const warehouse = screen.getByLabelText("المستودع");
    expect(warehouse).toBeEnabled();
    fireEvent.keyDown(warehouse, { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "الفرعي" }));
    fireEvent.click(within(productList).getByRole("button", { name: /أرز/ }));
    fireEvent.click(screen.getByRole("button", { name: "نقدي" }));
    fireEvent.change(screen.getByLabelText("المبلغ المستلم"), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "إتمام البيع (F5)" }));
    await waitFor(() => expect(fixture.save).toHaveBeenCalledTimes(1));
    const draft = fixture.save.mock.calls[0]![0];
    expect(draft.headerTaxYer).toBe(0);
    expect(draft.lines).toEqual([
      expect.objectContaining({
        productId: "milk",
        warehouseId: "w1",
        quantity: 2,
        lineTaxYer: 20,
      }),
      expect.objectContaining({ productId: "rice", warehouseId: "w2", quantity: 1, lineTaxYer: 5 }),
    ]);
    expect(saleTotalYer(draft.lines, draft.headerDiscountYer, draft.headerTaxYer)).toBe(275);
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(write.mock.calls[0]![0]).toContain("الرئيسي / أ");
    expect(write.mock.calls[0]![0]).toContain("الفرعي / رف &lt;ب&gt;");
    expect(write.mock.calls[0]![0]).toContain(
      '<span>المدفوع للفاتورة</span><span class="num">275.00</span>',
    );
    expect(write.mock.calls[0]![0]).not.toContain(
      '<span>المدفوع للفاتورة</span><span class="num">300.00</span>',
    );
  });

  it("shares the confirmed invoice as PDF or image without exposing restricted shelf data", async () => {
    fixture.canShelf = false;
    await renderPos();
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: /حليب/ }));
    fireEvent.change(screen.getByLabelText("المبلغ المستلم"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    const pdf = await screen.findByRole("button", { name: "مشاركة الفاتورة PDF" });
    await waitFor(() => expect(pdf).toBeEnabled());
    fireEvent.click(pdf);
    await waitFor(() =>
      expect(fixture.sharePdf).toHaveBeenCalledWith(
        expect.objectContaining({
          number: "42",
          showLocation: false,
          items: [expect.objectContaining({ location: null, name: "حليب" })],
        }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "مشاركة الفاتورة صورة" }));
    await waitFor(() =>
      expect(fixture.shareImage).toHaveBeenCalledWith(
        expect.objectContaining({ number: "42", showLocation: false }),
      ),
    );
  });

  it("queues the same tax only once when offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await renderPos();
    const product = within(screen.getByRole("list")).getByRole("button", { name: /حليب/ });
    fireEvent.click(product);
    fireEvent.change(screen.getByLabelText("ضريبة (%)"), { target: { value: "10" } });
    fireEvent.click(product);
    fireEvent.click(screen.getByRole("button", { name: "آجل" }));
    fireEvent.click(screen.getByRole("button", { name: "بيع آجل (F5)" }));
    await waitFor(() => expect(fixture.queue).toHaveBeenCalledTimes(1));
    const draft = fixture.queue.mock.calls[0]![0];
    expect(draft.headerTaxYer).toBe(0);
    expect(draft.lines[0].lineTaxYer).toBe(20);
    expect(saleTotalYer(draft.lines, draft.headerDiscountYer, draft.headerTaxYer)).toBe(220);
    expect(fixture.save).not.toHaveBeenCalled();
  });

  it("does not include shelf data in a receipt without field permission", async () => {
    fixture.canShelf = false;
    const write = vi.fn();
    vi.spyOn(window, "open").mockReturnValue({
      document: { write, close: vi.fn() },
    } as unknown as Window);
    await renderPos();
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: /حليب/ }));
    fireEvent.click(screen.getByRole("button", { name: "نقدي" }));
    fireEvent.change(screen.getByLabelText("المبلغ المستلم"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "إتمام البيع (F5)" }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(write.mock.calls[0]![0]).not.toContain("المستودع / الرف");
  });

  it("posts without printing when pressing F9", async () => {
    const open = vi.spyOn(window, "open");
    await renderPos();
    expect(screen.getByRole("button", { name: "ترحيل بدون طباعة" })).toHaveAttribute(
      "aria-keyshortcuts",
      "F9",
    );
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: /حليب/ }));
    const received = screen.getByLabelText("المبلغ المستلم");
    fireEvent.keyDown(received, { key: "F9" });
    await waitFor(() =>
      expect(fixture.save).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: null, customerName: "نقدي" }),
      ),
    );
    expect(fixture.post).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });
});
