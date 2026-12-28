import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  error: vi.fn(),
  rpc: vi.fn(),
  queue: vi.fn(),
  postedReturns: [] as { id: string; invoice_id: string; status: string; number: number }[],
  returnItems: [] as { id: string; return_id: string; product_id: string; quantity: number }[],
  failHistory: false,
  failItemPage: false,
  userId: "user-1",
  historyGate: null as Promise<void> | null,
  historyCalls: 0,
  isAdmin: false,
  saveSaleDraft: vi.fn(),
  postSaleDocument: vi.fn(),
  products: [{ id: "p1", name: "صنف", code: "123", barcode: "123", price: 150, unit: "حبة" }],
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
    {
      id: "line1",
      product_id: "p1",
      warehouse_id: "w1",
      quantity: 1,
      unit_price_yer: 100,
      unit_name: "حبة",
    },
    {
      id: "line2",
      product_id: "p1",
      warehouse_id: "w2",
      quantity: 1,
      unit_price_yer: 100,
      unit_name: "حبة",
    },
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
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    canAction: () => true,
    canField: () => true,
    canPage: () => true,
    can: (perm: string) => (perm === "admin" ? fixture.isAdmin : true),
    session: { user: { id: fixture.userId } },
  }),
}));
vi.mock("@/lib/sales-documents", () => ({
  saveSaleDraft: fixture.saveSaleDraft,
  postSaleDocument: fixture.postSaleDocument,
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: fixture.products,
    warehouses: fixture.warehouses,
  }),
}));
vi.mock("sonner", () => ({ toast: { error: fixture.error, success: vi.fn() } }));
vi.mock("@/lib/offline/rpc-queue", async (original) => ({
  ...(await original<typeof import("@/lib/offline/rpc-queue")>()),
  enqueueRpc: fixture.queue,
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
    from: (table: string) => {
      const data =
        table === "sale_line_snapshots"
          ? [{ line_id: "line2", shelf: "A5" }]
          : table === "sales_invoices"
            ? fixture.invoices
            : table === "sales_items"
              ? fixture.items
              : table === "sales_returns"
                ? fixture.postedReturns
                : table === "sales_return_items"
                  ? fixture.returnItems
                  : [];
      let selectedReturnIds: string[] = [];
      const query = {
        select: () => query,
        eq: () => query,
        in: (_field: string, ids: string[]) => {
          selectedReturnIds = ids;
          return query;
        },
        order: () => query,
        range: async (from: number) => {
          if (table === "sales_returns") {
            fixture.historyCalls++;
            if (fixture.historyGate) await fixture.historyGate;
          }
          if ((table === "sales_return_items" || table === "sales_returns") && fixture.failHistory)
            return { data: null, count: null, error: new Error("history unavailable") };
          if (table === "sales_items" && from > 0 && fixture.failItemPage)
            return { data: null, count: null, error: new Error("item page unavailable") };
          const result =
            table === "sales_return_items"
              ? fixture.returnItems.filter((item) => selectedReturnIds.includes(item.return_id))
              : data;
          return { data: result.slice(from, from + 1), count: result.length, error: null };
        },
        limit: () => query,
        then: (resolve: (value: unknown) => void) =>
          Promise.resolve({ data, error: null }).then(resolve),
      };
      return query;
    },
    rpc: fixture.rpc,
  },
}));

import { Route } from "@/routes/returns";
const ReturnsPage = Route.options.component!;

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
    fixture.queue.mockReset().mockResolvedValue(undefined);
    fixture.postedReturns = [];
    fixture.returnItems = [];
    fixture.failHistory = false;
    fixture.failItemPage = false;
    fixture.userId = "user-1";
    fixture.historyGate = null;
    fixture.historyCalls = 0;
    fixture.isAdmin = false;
    fixture.saveSaleDraft.mockReset().mockResolvedValue({ id: "sale-draft-1" });
    fixture.postSaleDocument.mockReset().mockResolvedValue("posted");
  });

  it("returns a single source line to its own warehouse", async () => {
    const inputs = await openReturn();
    expect(await screen.findByText(/الرف وقت البيع: A5/)).toBeInTheDocument();
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    expect(fixture.rpc).toHaveBeenCalledWith(
      "post_return",
      expect.objectContaining({
        _warehouse: "w2",
        _customer_id: null,
        _items: [expect.objectContaining({ original_line_id: "line2" })],
      }),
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

  it("blocks duplicate lines when previous return pages leave insufficient sold quantity", async () => {
    fixture.postedReturns = [
      { id: "return-1", invoice_id: "invoice", status: "posted", number: 1 },
      { id: "return-2", invoice_id: "invoice", status: "posted", number: 2 },
    ];
    fixture.returnItems = [
      { id: "return-item-1", return_id: "return-1", product_id: "p1", quantity: 0.4 },
      { id: "return-item-2", return_id: "return-2", product_id: "p1", quantity: 0.7 },
    ];
    const inputs = await openReturn();
    fireEvent.change(inputs[0]!, { target: { value: "0.5" } });
    fireEvent.change(inputs[1]!, { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "الفرعي" }));
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() =>
      expect(fixture.error).toHaveBeenCalledWith(
        "إجمالي المرتجع مع المرتجعات السابقة يتجاوز كمية الصنف المباعة",
      ),
    );
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(inputs[0]).toHaveValue(0.5);
  });

  it("allows duplicate lines when the combined amount is within the remaining quantity", async () => {
    fixture.postedReturns = [
      { id: "return-1", invoice_id: "invoice", status: "posted", number: 1 },
    ];
    fixture.returnItems = [
      { id: "return-item-1", return_id: "return-1", product_id: "p1", quantity: 0.2 },
    ];
    const inputs = await openReturn();
    fireEvent.change(inputs[0]!, { target: { value: "0.5" } });
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "الفرعي" }));
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
  });

  it("accepts decimal totals that equal the sold quantity", async () => {
    fixture.items[0]!.quantity = 0.1;
    fixture.items[1]!.quantity = 0.2;
    fixture.postedReturns = [
      { id: "return-1", invoice_id: "invoice", status: "posted", number: 1 },
    ];
    fixture.returnItems = [
      { id: "return-item-1", return_id: "return-1", product_id: "p1", quantity: 0.1 },
    ];
    try {
      const inputs = await openReturn();
      fireEvent.change(inputs[0]!, { target: { value: "0.1" } });
      fireEvent.change(inputs[1]!, { target: { value: "0.1" } });
      fireEvent.click(screen.getByRole("button", { name: "الفرعي" }));
      fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
      await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    } finally {
      fixture.items[0]!.quantity = 1;
      fixture.items[1]!.quantity = 1;
    }
  });

  it("keeps the return when the previous-return check fails", async () => {
    fixture.failHistory = true;
    const inputs = await openReturn();
    fireEvent.change(inputs[0]!, { target: { value: "1" } });
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "الفرعي" }));
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() =>
      expect(fixture.error).toHaveBeenCalledWith(
        "تعذر التحقق من المرتجعات السابقة؛ أعد المحاولة عند توفر الاتصال",
      ),
    );
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(inputs[0]).toHaveValue(1);
  });

  it("does not require the extra history lookup for a single return line", async () => {
    fixture.failHistory = true;
    const inputs = await openReturn();
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
  });

  it("keeps the existing offline queue flow for duplicate lines", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const inputs = await openReturn();
      fireEvent.change(inputs[0]!, { target: { value: "1" } });
      fireEvent.change(inputs[1]!, { target: { value: "1" } });
      fireEvent.click(screen.getByRole("button", { name: "الفرعي" }));
      fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
      await waitFor(() =>
        expect(fixture.queue).toHaveBeenCalledWith(
          expect.objectContaining({ name: "post_return_offline" }),
        ),
      );
      expect(fixture.historyCalls).toBe(0);
    } finally {
      online.mockRestore();
    }
  });

  it("does not post an old user's return after the active account changes during validation", async () => {
    let release!: () => void;
    fixture.historyGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const page = render(<ReturnsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /#42/ }));
    await screen.findByText("مستودع البيع: الفرعي");
    const inputs = screen.getAllByRole("spinbutton");
    fireEvent.change(inputs[0]!, { target: { value: "1" } });
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "الفرعي" }));
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    await waitFor(() => expect(fixture.historyCalls).toBeGreaterThan(0));
    fixture.userId = "user-2";
    page.rerender(<ReturnsPage />);
    release();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "اعتماد المرتجع" })).toBeEnabled(),
    );
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it("rejects a negative quantity instead of silently ignoring that line", async () => {
    const inputs = await openReturn();
    fireEvent.change(inputs[0]!, { target: { value: "-1" } });
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع" }));
    expect(fixture.error).toHaveBeenCalledWith("أدخل كمية مرتجعة صالحة غير سالبة");
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it("does not show partial invoice lines when a later item page fails", async () => {
    fixture.failItemPage = true;
    render(<ReturnsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /#42/ }));
    await waitFor(() =>
      expect(fixture.error).toHaveBeenCalledWith(
        "تعذر تحميل أصناف الفاتورة كاملة؛ أعد المحاولة عند الاتصال",
      ),
    );
    expect(screen.queryByText("مستودع البيع: الرئيسي")).not.toBeInTheDocument();
  });

  it("shows the sold unit and warns about conversion for larger units", async () => {
    fixture.items[1]!.unit_name = "درزن";
    try {
      await openReturn();
      expect(screen.getByText(/\/ درزن/)).toBeInTheDocument();
      expect(screen.getByText(/قد لا يحوّل الخادم وحدة البيع/)).toBeInTheDocument();
    } finally {
      fixture.items[1]!.unit_name = "حبة";
    }
  });

  it("does not silently pick a line when a barcode matches more than one", async () => {
    await openReturn();
    expect(screen.getByRole("status")).toHaveTextContent("سجّل كل بند في مرتجع مستقل");
    fireEvent.click(screen.getByRole("button", { name: "مسح" }));
    expect(fixture.error).toHaveBeenCalledWith(
      "الصنف موجود في أكثر من بند؛ أدخل الكمية في البند المطلوب يدويًا",
    );
  });

  it("locks return without invoice for non-admin users", async () => {
    fixture.isAdmin = false;
    render(<ReturnsPage />);
    const tab = await screen.findByRole("tab", { name: /مرتجع بدون فاتورة/ });
    expect(tab).toBeDisabled();
    expect(tab).toHaveTextContent("للمدير فقط");
  });

  it("allows admins to submit a return without an invoice", async () => {
    fixture.isAdmin = true;
    render(<ReturnsPage />);
    const tab = await screen.findByRole("tab", { name: /مرتجع بدون فاتورة/ });
    expect(tab).toBeEnabled();
    fireEvent.click(tab);
    fireEvent.click(await screen.findByRole("button", { name: /صنف/ }));
    fireEvent.click(screen.getByRole("button", { name: "اعتماد المرتجع بدون فاتورة" }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    expect(fixture.rpc).toHaveBeenCalledWith(
      "post_return",
      expect.objectContaining({
        _invoice_id: null,
        _items: [
          expect.objectContaining({ original_line_id: null, product_id: "p1", quantity: 1 }),
        ],
      }),
    );
  });

  it("handles product exchange with difference calculation and linked sale invoice", async () => {
    fixture.rpc.mockResolvedValue({ data: "return-uuid-1234", error: null });
    render(<ReturnsPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /استبدال أصناف/ }));
    fireEvent.click(await screen.findByRole("button", { name: /#42/ }));
    await screen.findByText("مستودع البيع: الفرعي");
    const inputs = screen.getAllByRole("spinbutton");
    fireEvent.change(inputs[1]!, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /\+ ١٥٠|\+ 150/ }));
    expect(screen.getByText("يدفع العميل")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "اعتماد الاستبدال" }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(fixture.saveSaleDraft).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(fixture.postSaleDocument).toHaveBeenCalledWith("sale-draft-1", undefined, "user-1"),
    );
  });
});
