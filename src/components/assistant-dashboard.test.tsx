import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixtures = vi.hoisted(() => ({
  balances: vi.fn(),
  sales: vi.fn(),
  blockedPage: "",
  overdue: vi.fn(),
  low: vi.fn(),
  stagnant: vi.fn(),
  expiring: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/inventory">{children}</a>,
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    canPage: (page: string) => page !== fixtures.blockedPage,
    canField: () => true,
    can: () => true,
  }),
}));
vi.mock("@/lib/assistant", () => ({
  getAssistantSalesTotals: fixtures.sales,
  getOverdueCustomers: fixtures.overdue,
  getCustomerBalances: fixtures.balances,
  getLowStockItems: fixtures.low,
  getStagnantItems: fixtures.stagnant,
  getExpiringItems: fixtures.expiring,
  getDailyReportSummary: vi.fn(),
  getWeeklyReportSummary: vi.fn(),
  getShopName: async () => "متجر تجريبي",
  getShopPhone: async () => "967700000000",
  buildCustomerOfferMessage: ({ discountPercent }: { discountPercent: number }) =>
    `خصم ${discountPercent}%`,
  buildOverdueReminderMessage: () => "رسالة رصيد",
  buildLowStockAlertMessage: () => "رسالة نقص",
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { AssistantDashboard } from "./assistant-dashboard";

describe("free assistant dashboard", () => {
  beforeEach(() => {
    fixtures.blockedPage = "";
    fixtures.sales
      .mockReset()
      .mockResolvedValue({ start: "2026-01-19", end: "2026-01-21", total: 150, count: 2 });
    fixtures.overdue.mockReset().mockResolvedValue([]);
    fixtures.balances.mockReset().mockResolvedValue([]);
    fixtures.low.mockReset().mockResolvedValue([
      {
        id: "p",
        name: "قلم",
        code: "P",
        warehouseId: "w",
        warehouseName: "المخزن",
        currentQty: 1,
        reorderLevel: 3,
        shortage: 2,
      },
    ]);
    fixtures.stagnant.mockReset().mockResolvedValue([]);
    fixtures.expiring.mockReset().mockResolvedValue([]);
    vi.spyOn(window, "open").mockImplementation(() => null);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("answers from current stock and previews editable WhatsApp text before opening", async () => {
    render(<AssistantDashboard />);
    await screen.findByRole("button", { name: "تحديث البيانات" });
    fireEvent.change(screen.getByLabelText("سؤالك"), { target: { value: "ما الأصناف الناقصة؟" } });
    fireEvent.click(screen.getByRole("button", { name: "اسأل" }));
    expect(await within(screen.getByRole("log")).findByText(/الحد 3/)).toHaveTextContent("قلم");
    expect(screen.getByRole("log")).toHaveTextContent("لا يمكن توقع موعد النفاد");

    fireEvent.click(screen.getByRole("button", { name: "إرسال تنبيه" }));
    const dialog = await screen.findByRole("dialog", { name: "مراجعة رسالة واتساب" });
    expect(window.open).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("الرسالة"), {
      target: { value: "رسالة معدلة" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "فتح واتساب" }));
    await waitFor(() => expect(window.open).toHaveBeenCalledOnce());
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining(encodeURIComponent("رسالة معدلة")),
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("retains replies and interprets a sales follow-up until the user resets the conversation", async () => {
    render(<AssistantDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: "كم مبيعات اليوم؟" }));
    const log = screen.getByRole("log");
    expect(await within(log).findByText(/المبيعات المرحلة/)).toHaveTextContent("150");
    fireEvent.change(screen.getByLabelText("سؤالك"), { target: { value: "والأسبوع؟" } });
    fireEvent.click(screen.getByRole("button", { name: "اسأل" }));
    await waitFor(() => expect(fixtures.sales.mock.calls).toEqual([["day"], ["week"]]));
    expect(await within(log).findByText("والأسبوع؟")).toBeInTheDocument();
    expect(within(log).getByText("كم مبيعات اليوم؟")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "محادثة جديدة" }));
    expect(within(log).queryByText("والأسبوع؟")).not.toBeInTheDocument();
  });

  it("does not read sales figures if the user lacks the sales reports permission", async () => {
    fixtures.blockedPage = "reports";
    render(<AssistantDashboard />);
    const question = await screen.findByLabelText("سؤالك");
    fireEvent.change(question, { target: { value: "ما إجمالي المبيعات؟" } });
    fireEvent.click(screen.getByRole("button", { name: "اسأل" }));
    expect(
      await within(screen.getByRole("log")).findByText(/غير متاح بصلاحياتك/),
    ).toBeInTheDocument();
    expect(fixtures.sales).not.toHaveBeenCalled();
  });

  it("allows editing an offer percentage and text before opening WhatsApp", async () => {
    fixtures.overdue.mockResolvedValue([
      {
        id: "c",
        name: "عميل",
        phone: "967700000000",
        balanceYer: 50,
        creditLimitYer: 100,
        daysOverdue: 2,
        oldestDueDate: "2026-01-01",
      },
    ]);
    render(<AssistantDashboard />);
    await screen.findByRole("button", { name: "تحديث البيانات" });
    fireEvent.mouseDown(screen.getByRole("tab", { name: "استحقاقات للمراجعة" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await screen.findByRole("button", { name: "إعداد عرض" }));
    const dialog = await screen.findByRole("dialog", { name: "مراجعة رسالة واتساب" });
    fireEvent.change(within(dialog).getByLabelText("نسبة الخصم %"), { target: { value: "7" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "تحديث نص العرض" }));
    expect(within(dialog).getByLabelText("الرسالة")).toHaveValue("خصم 7%");
    expect(window.open).not.toHaveBeenCalled();
  });

  it("retains customer balances without a dated overdue invoice", async () => {
    fixtures.balances.mockResolvedValue([
      {
        id: "b",
        name: "رصيد قديم",
        phone: "",
        balanceYer: 500,
        creditLimitYer: 0,
        lastSaleAt: null,
      },
    ]);
    render(<AssistantDashboard />);
    await screen.findByRole("button", { name: "تحديث البيانات" });
    fireEvent.mouseDown(screen.getByRole("tab", { name: "أرصدة العملاء" }), {
      button: 0,
      ctrlKey: false,
    });
    expect(await screen.findByText("رصيد قديم")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إعداد تذكير" })).toBeInTheDocument();
  });

  it("shows an error while still loading available warehouse information", async () => {
    fixtures.overdue.mockRejectedValue({ message: "تعذر قراءة الفواتير" });
    render(<AssistantDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("تعذر قراءة الفواتير");
    expect(screen.getByText("قلم")).toBeInTheDocument();
  });
});
