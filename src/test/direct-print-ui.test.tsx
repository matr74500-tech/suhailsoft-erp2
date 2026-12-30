import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

import { DirectPrintBar } from "@/components/sales/DirectPrintBar";
import { DirectPrintSettingsPanel } from "@/components/sales/DirectPrintSettingsPanel";
import { getScreenPrintConfig } from "@/lib/direct-print";

describe("DirectPrint UI controls", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders visible auto-print and on-demand direct-print toggles per screen independently", () => {
    render(
      <div>
        <DirectPrintBar screen="quick" userId="u-1" />
        <DirectPrintBar screen="orders" userId="u-1" />
      </div>,
    );

    const autoButtons = screen.getAllByRole("button", { name: /طباعة تلقائية:/ });
    expect(autoButtons).toHaveLength(2);
    expect(autoButtons[0]).toHaveAttribute("aria-pressed", "true");
    expect(autoButtons[1]).toHaveAttribute("aria-pressed", "false");

    // Toggle auto-print OFF on "quick" and ON on "orders"
    fireEvent.click(autoButtons[0]!);
    fireEvent.click(autoButtons[1]!);

    expect(getScreenPrintConfig("quick", "u-1").autoPrint).toBe(false);
    expect(getScreenPrintConfig("orders", "u-1").autoPrint).toBe(true);

    const directButtons = screen.getAllByRole("button", { name: /طباعة مباشرة:/ });
    expect(directButtons[0]).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(directButtons[0]!);

    expect(getScreenPrintConfig("quick", "u-1").directPrintEnabled).toBe(true);
    expect(getScreenPrintConfig("orders", "u-1").directPrintEnabled).toBe(false);
  });

  it("manages all 9 sales screens independently inside DirectPrintSettingsPanel", () => {
    render(<DirectPrintSettingsPanel userId="u-2" />);

    expect(screen.getByRole("button", { name: /نقطة البيع \(POS\)/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /مرتجعات المبيعات/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /أذون التسليم|أذونات التسليم/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /مرتجعات المبيعات/ }));
    const directToggle = screen.getByRole("button", { name: /تشغيل الطباعة المباشرة/ });
    const autoToggle = screen.getByRole("button", { name: /الطباعة التلقائية عند الحفظ\/الترحيل/ });

    expect(directToggle).toHaveAttribute("aria-pressed", "false");
    expect(autoToggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(directToggle);
    fireEvent.click(autoToggle);

    expect(getScreenPrintConfig("returns", "u-2").directPrintEnabled).toBe(true);
    expect(getScreenPrintConfig("returns", "u-2").autoPrint).toBe(true);
    expect(getScreenPrintConfig("quick", "u-2").directPrintEnabled).toBe(false);
  });
});
