import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExpenseTemplatesBar } from "@/components/expenses/ExpenseTemplatesBar";
import { DebtFollowUpPanel } from "@/components/customers/DebtFollowUpPanel";
import type { Customer, Voucher } from "@/lib/customers-mappers";

describe("Phase 3 Daily Ops UI smoke tests", () => {
  it("renders default expense templates and applies clicked template", () => {
    localStorage.clear();
    const onApply = vi.fn();
    render(
      <ExpenseTemplatesBar
        userId="u1"
        expenseTypes={[{ value: "operating", label: "تشغيلي" }]}
        expenseCategories={[{ value: "utilities", label: "كهرباء ومياه" }]}
        paymentMethods={["نقداً", "بنك"]}
        onApplyTemplate={onApply}
      />,
    );

    const templateBtn = screen.getByRole("button", { name: /^كهرباء ومياه$/ });
    expect(templateBtn).toBeInTheDocument();
    fireEvent.click(templateBtn);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining("كهرباء"),
      }),
    );
  });

  it("renders DebtFollowUpPanel and triggers quick receipt and WhatsApp reminder", () => {
    const onQuickReceipt = vi.fn();
    const onSendWhatsApp = vi.fn();
    const customers: Customer[] = [
      {
        id: "c1",
        name: "متجر النور",
        phone: "777111222",
        balance: 50000,
        creditLimit: 30000,
        code: "C-1",
        address: "",
        notes: "",
        active: true,
        priceCategoryId: null,
        salesRepId: null,
        branchId: null,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      } as unknown as Customer,
    ];
    const vouchers: Voucher[] = [];

    render(
      <DebtFollowUpPanel
        customers={customers}
        vouchers={vouchers}
        shopName="مخزوني"
        canReceipt={true}
        onQuickReceipt={onQuickReceipt}
        onSendWhatsApp={onSendWhatsApp}
      />,
    );

    expect(screen.getByText("متجر النور")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /سند قبض/i }));
    expect(onQuickReceipt).toHaveBeenCalledWith(customers[0]);
    fireEvent.click(screen.getByRole("button", { name: /تذكير واتساب/i }));
    expect(onSendWhatsApp).toHaveBeenCalledTimes(1);
    expect(onSendWhatsApp.mock.calls[0]?.[1]).toContain("متجر النور");
  });
});
