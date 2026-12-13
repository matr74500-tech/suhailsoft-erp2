import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { APP_NAV, ADMIN_ONLY } from "./app-navigation";
import { sectionForPath } from "@/lib/app-sections";
import { availableDashboardShortcuts, resolveSavedShortcuts } from "@/lib/dashboard-shortcuts";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/inventory" }),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u" } },
    loading: false,
    username: "مستخدم",
    roles: ["cashier"],
    canPage: (key: string) => ["dashboard", "inventory", "sales", "cash", "backup"].includes(key),
    can: () => false,
    signOut: vi.fn(),
  }),
}));
vi.mock("@/components/CommandPalette", () => ({ CommandPalette: () => null }));
vi.mock("@/components/GlobalSearch", () => ({ GlobalSearch: () => null }));
vi.mock("@/components/LowStockWatcher", () => ({ LowStockWatcher: () => null }));
vi.mock("@/components/OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("@/components/OfflineQueue", () => ({ OfflineQueue: () => null }));
import { AppShell } from "./AppShell";

describe("application navigation", () => {
  it("organizes each page once and applies the same groups on the dashboard", () => {
    const all = availableDashboardShortcuts(() => true, true);
    expect(new Set(APP_NAV.map((item) => item.to)).size).toBe(APP_NAV.length);
    for (const item of APP_NAV.filter((item) => item.to !== "/")) {
      expect(
        all.some(
          (shortcut) => shortcut.to === item.to && shortcut.group === sectionForPath(item.to),
        ),
      ).toBe(true);
    }
    expect(sectionForPath("/cash")).toBe("finance");
    expect(sectionForPath("/expenses")).toBe("finance");
    expect(sectionForPath("/sales/reports")).toBe("reports");
    expect(sectionForPath("/reorders")).toBe("purchases");
  });
  it("filters admin pages even when other page permissions are granted and preserves saved favorites", () => {
    const all = availableDashboardShortcuts(() => true, false);
    expect(all.some((item) => ADMIN_ONLY.includes(item.to))).toBe(false);
    expect(
      availableDashboardShortcuts(() => true, true).some((item) => item.to === "/backup"),
    ).toBe(true);
    expect(
      resolveSavedShortcuts(
        [{ id: "one", label: "مبيعاتي", page_path: "/sales", icon: "ShoppingCart" }],
        () => true,
      ),
    ).toMatchObject([{ label: "مبيعاتي", to: "/sales" }]);
  });
  it("expands sections, opens the active section and hides unavailable pages", () => {
    render(
      <AppShell>
        <span>محتوى</span>
      </AppShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "فتح القائمة" }));
    const nav = screen.getByRole("navigation", { name: "صفحات التطبيق" });
    expect(within(nav).getByRole("button", { name: "المخزون والمستودعات" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(nav).getByRole("link", { name: "الأصناف والمخزون" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const sales = within(nav).getByRole("button", { name: "المبيعات والعملاء" });
    expect(sales).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(sales);
    expect(within(nav).getByRole("link", { name: "نقطة البيع" })).toHaveAttribute(
      "href",
      "/sales/pos",
    );
    fireEvent.click(sales);
    expect(within(nav).queryByRole("link", { name: "نقطة البيع" })).not.toBeInTheDocument();
    expect(
      within(nav).queryByRole("button", { name: "المشتريات والموردون" }),
    ).not.toBeInTheDocument();
    expect(
      within(nav).queryByRole("button", { name: "الإعدادات والإدارة" }),
    ).not.toBeInTheDocument();
  });
});
