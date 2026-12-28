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
  infos: vi.fn(),
  canOverridePrice: true,
  products: [
    {
      id: "tiered-1",
      name: "شاي ممتاز",
      code: "T1",
      barcode: "555",
      custom_barcode: null,
      unit: "حبة",
      price: 100,
      price_half: 90,
      price_wholesale: 80,
      price_bulk: 70,
      price_special: 60,
      shelf: "أ",
      warehouse_id: "w1",
      category_id: null,
    },
  ],
  warehouses: [{ id: "w1", name: "الرئيسي" }],
  shelves: [{ product_id: "tiered-1", warehouse_id: "w1", shelf: "أ", quantity: 25 }],
  units: [] as { id: string; name: string }[],
  rates: [{ currency_code: "YER", rate_to_yer: 1 }],
  customers: [] as { id: string; name: string; balance_yer?: number }[],
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/SalesWorkspace", () => ({
  SalesDocumentHeader: ({ actions }: { actions: ReactNode }) => <>{actions}</>,
  SalesTotals: ({ total, tax }: { total: number; tax: number }) => (
    <div aria-label="ملخص الفاتورة">
      الإجمالي: {total.toFixed(2)}؛ الضريبة: {tax.toFixed(2)}
    </div>
  ),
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
    categories: [],
    units: fixture.units,
    exchangeRates: fixture.rates,
    settings: null,
    loading: false,
    qty: () => 25,
    reload: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1", email: "user@example.invalid" } },
    canAction: (action: string) =>
      action === "sales.override_price" ? fixture.canOverridePrice : true,
    canPage: () => true,
    canField: () => true,
  }),
}));
vi.mock("sonner", () => ({
  toast: { error: fixture.errors, success: vi.fn(), info: fixture.infos },
}));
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

import { Route as QuickRoute } from "@/routes/sales/quick";
import { Route as PosRoute } from "@/routes/sales/pos";
import { Route as InvoiceRoute } from "@/routes/sales/invoice";

const QuickSalePage = QuickRoute.options.component!;
const POSPage = PosRoute.options.component!;
const SalesInvoicePage = InvoiceRoute.options.component!;

describe("price tier keyboard switching and lower-bound negotiation across sales screens", () => {
  beforeEach(() => {
    fixture.canOverridePrice = true;
    fixture.errors.mockClear();
    fixture.infos.mockClear();
    fixture.save.mockReset().mockResolvedValue({ id: "inv-1", number: "99", paidAmount: 160 });
    fixture.post.mockReset().mockResolvedValue("posted");
    fixture.queue.mockReset().mockResolvedValue(undefined);
    fixture.customerRpc.mockReset().mockResolvedValue({ data: null, error: null });
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.hasPointerCapture = vi.fn(() => false);
    Element.prototype.setPointerCapture = vi.fn();
    Element.prototype.releasePointerCapture = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("switches price tiers with F6 / Shift+F6 and negotiates received amount >= lowest tier in QuickSalePage", async () => {
    render(<QuickSalePage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(screen.getByText("الرئيسي")).toBeInTheDocument());

    const search = screen.getByPlaceholderText(/ابحث بالاسم/i) as HTMLInputElement;
    fireEvent.change(search, { target: { value: "555" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.change(search, { target: { value: "555" } });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 200.00");

    // F6 cycles retail -> half-wholesale (90 * 2 = 180)
    fireEvent.keyDown(window, { key: "F6" });
    expect(screen.getByRole("button", { name: /تبديل شريحة السعر.*نصف جملة/ })).toBeInTheDocument();
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 180.00");

    // F6 again cycles half-wholesale -> wholesale (80 * 2 = 160)
    fireEvent.keyDown(window, { key: "F6" });
    expect(screen.getByRole("button", { name: /تبديل شريحة السعر.*جملة/ })).toBeInTheDocument();
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 160.00");

    // Shift+F6 cycles backward -> half-wholesale -> retail (200)
    fireEvent.keyDown(window, { key: "F6", shiftKey: true });
    expect(screen.getByRole("button", { name: /تبديل شريحة السعر.*نصف جملة/ })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "F6", shiftKey: true });
    expect(screen.getByRole("button", { name: /تبديل شريحة السعر.*تجزئة/ })).toBeInTheDocument();
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 200.00");

    // Received amount below lowest tier (120) disables submission and shows floor error
    const received = screen.getByLabelText("المبلغ المستلم / ر.ي");
    fireEvent.change(received, { target: { value: "110" } });
    expect(screen.getByText("المبلغ أقل من أقل شريحة سعر")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" })).toBeDisabled();
    fireEvent.keyDown(received, { key: "Enter" });
    expect(fixture.errors).toHaveBeenCalledWith(
      expect.stringMatching(/المبلغ المستلم أقل من أقل شريحة سعر/),
    );
    expect(fixture.save).not.toHaveBeenCalled();

    // Received amount within [minTier (120), retail (200)]: 160 belongs to wholesale (80/unit)
    fireEvent.change(received, { target: { value: "160" } });
    expect(screen.getByText("احتساب تلقائي حسب المبلغ المستلم")).toBeInTheDocument();
    expect(screen.getByText("حسب المبلغ المستلم")).toBeInTheDocument();
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 160.00");

    // Pressing F6 inside the received input still works smoothly
    fireEvent.keyDown(received, { key: "F6" });
    expect(screen.getByRole("button", { name: /تبديل شريحة السعر.*نصف جملة/ })).toBeInTheDocument();

    // Reset to retail and confirm 160 posts as price_wholesale (80/unit) with automatic Cash Customer
    expect(screen.getByText("عميل نقدي")).toBeInTheDocument();
    expect(screen.getByText("(تلقائي)")).toBeInTheDocument();
    fireEvent.keyDown(received, { key: "F6", shiftKey: true });
    fireEvent.click(screen.getByRole("button", { name: "ترحيل الفاتورة بدون طباعة" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() => expect(fixture.save).toHaveBeenCalledTimes(1));
    expect(fixture.save).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: null,
        customerName: "نقدي",
        receivedAmountYer: 160,
        lines: [
          expect.objectContaining({
            productId: "tiered-1",
            quantity: 2,
            unitPriceYer: 80,
            tier: "price_wholesale",
          }),
        ],
      }),
    );
  });

  it("switches price tiers with F6 and sells by classified tier in POSPage", async () => {
    render(<POSPage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const productList = screen.getByRole("list");
    const productButton = within(productList).getByRole("button", { name: /شاي ممتاز/ });
    fireEvent.click(productButton);
    fireEvent.click(productButton);

    // F6 cycles retail -> half-wholesale (180)
    fireEvent.keyDown(window, { key: "F6" });
    expect(screen.getByRole("button", { name: /تبديل شريحة السعر.*نصف جملة/ })).toBeInTheDocument();
    expect(screen.getAllByText("180.00 ر.ي").length).toBeGreaterThanOrEqual(1);

    // Shift+F6 back to retail (200)
    fireEvent.keyDown(window, { key: "F6", shiftKey: true });
    expect(screen.getAllByText("200.00 ر.ي").length).toBeGreaterThanOrEqual(1);

    const amount = screen.getByLabelText("المبلغ المستلم");
    // 110 is below lowest tier (120)
    fireEvent.change(amount, { target: { value: "110" } });
    expect(screen.getByText(/المبلغ أقل من أقل شريحة سعر/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ترحيل بدون طباعة" })).toBeDisabled();

    // 170 => 85/unit, nearest tier (downward tie-break between 80 & 90) is price_wholesale
    fireEvent.change(amount, { target: { value: "170" } });
    expect(screen.getByText("احتساب تلقائي حسب المبلغ المستلم")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await waitFor(() => expect(fixture.save).toHaveBeenCalledTimes(1));
    expect(fixture.save).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: null,
        customerName: "نقدي",
        receivedAmountYer: 170,
        lines: [
          expect.objectContaining({
            productId: "tiered-1",
            quantity: 2,
            unitPriceYer: 85,
            tier: "price_wholesale",
          }),
        ],
      }),
    );
  });

  it("switches price tiers with F6 and negotiates received amount in SalesInvoicePage", async () => {
    render(<SalesInvoicePage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const search = screen.getByPlaceholderText(/ابحث باسم الصنف/i);
    fireEvent.change(search, { target: { value: "555" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.change(screen.getByLabelText("الكمية شاي ممتاز"), { target: { value: "2" } });

    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 200.00");

    fireEvent.keyDown(window, { key: "F6" });
    expect(screen.getByRole("button", { name: /تبديل شريحة السعر.*نصف جملة/ })).toBeInTheDocument();
    expect(screen.getByLabelText("ملخص الفاتورة")).toHaveTextContent("الإجمالي: 180.00");

    const received = screen.getByLabelText("المبلغ المستلم / ر.ي");
    fireEvent.change(received, { target: { value: "100" } });
    expect(screen.getByText("المبلغ أقل من أقل شريحة سعر")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ترحيل بدون طباعة" })).toBeDisabled();

    // 140 => 70/unit => price_bulk (جملة الجملة)
    fireEvent.change(received, { target: { value: "140" } });
    expect(screen.getByText("احتساب تلقائي حسب المبلغ المستلم")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ترحيل بدون طباعة" }));
    fireEvent.click(await screen.findByRole("button", { name: "تأكيد والترحيل كعميل نقدي" }));

    await waitFor(() => expect(fixture.save).toHaveBeenCalledTimes(1));
    expect(fixture.save).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: null,
        customerName: "نقدي",
        receivedAmountYer: 140,
        lines: [
          expect.objectContaining({
            productId: "tiered-1",
            quantity: 2,
            unitPriceYer: 70,
            tier: "price_bulk",
          }),
        ],
      }),
    );
  });
});
