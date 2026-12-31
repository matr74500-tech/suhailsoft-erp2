import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n-provider";
import type { ReactNode } from "react";
import { APP_NAV, ADMIN_ONLY } from "./app-navigation";
import { sectionForPath } from "@/lib/app-sections";
import { availableDashboardShortcuts, resolveSavedShortcuts } from "@/lib/dashboard-shortcuts";

const inventoryGranted = vi.hoisted(() => ({ value: true, path: "/inventory", assistant: false }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: inventoryGranted.path }),
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u" } },
    loading: false,
    username: "مستخدم",
    roles: ["cashier"],
    canPage: (key: string) =>
      key === "assistant"
        ? inventoryGranted.assistant
        : key === "inventory"
          ? inventoryGranted.value
          : ["dashboard", "sales", "cash", "backup"].includes(key),
    canField: () => true,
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
  it("opens the supplied comprehensive search from the header only when requested", () => {
    inventoryGranted.value = false;
    render(
      <AppShell
        searchContent={(close) => (
          <div>
            <div role="group" aria-label="تصفية نتائج البحث">
              الفلاتر
            </div>
            <button onClick={close}>اختيار نتيجة</button>
          </div>
        )}
      >
        <span>محتوى</span>
      </AppShell>,
      { wrapper: I18nProvider },
    );
    expect(screen.queryByRole("group", { name: "تصفية نتائج البحث" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "بحث سريع عن صنف" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "البحث الشامل" }));
    expect(screen.getByRole("dialog", { name: "البحث الشامل" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "تصفية نتائج البحث" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "اختيار نتيجة" }));
    expect(screen.queryByRole("group", { name: "تصفية نتائج البحث" })).not.toBeInTheDocument();
    inventoryGranted.value = true;
  });
  it("opens the free chat from the home header only with assistant access", () => {
    inventoryGranted.path = "/";
    try {
      const { rerender } = render(<AppShell>الرئيسية</AppShell>, { wrapper: I18nProvider });
      expect(screen.queryByRole("button", { name: "فتح دردشة المساعد" })).not.toBeInTheDocument();
      inventoryGranted.assistant = true;
      rerender(<AppShell>الرئيسية</AppShell>);
      fireEvent.click(screen.getByRole("button", { name: "فتح دردشة المساعد" }));
      expect(screen.getByRole("dialog", { name: "دردشة المساعد" })).toBeInTheDocument();
    } finally {
      inventoryGranted.path = "/inventory";
      inventoryGranted.assistant = false;
    }
  });

  it("expands sections, opens the active section and hides unavailable pages", () => {
    render(
      <AppShell>
        <span>محتوى</span>
      </AppShell>,
      { wrapper: I18nProvider },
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

  it("switches between phone and desktop browser viewports on small screens", () => {
    const originalScreenWidth = window.screen.width;
    const originalViewport = document.querySelector('meta[name="viewport"]');
    const viewport = document.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    Object.defineProperty(window.screen, "width", { configurable: true, value: 390 });
    localStorage.removeItem("erp_desktop_viewport");
    document.head.append(viewport);

    try {
      render(<AppShell>محتوى</AppShell>, { wrapper: I18nProvider });
      fireEvent.click(screen.getByRole("button", { name: "فتح القائمة" }));
      fireEvent.click(screen.getByRole("button", { name: "عرض نسخة الكمبيوتر" }));
      expect(viewport).toHaveAttribute(
        "content",
        "width=1024, initial-scale=1, viewport-fit=cover",
      );

      fireEvent.click(screen.getByRole("button", { name: "العودة إلى عرض الهاتف" }));
      expect(viewport).toHaveAttribute(
        "content",
        "width=device-width, initial-scale=1, viewport-fit=cover",
      );
    } finally {
      localStorage.removeItem("erp_desktop_viewport");
      viewport.remove();
      if (originalViewport) document.head.append(originalViewport);
      Object.defineProperty(window.screen, "width", {
        configurable: true,
        value: originalScreenWidth,
      });
    }
  });

  it("keeps desktop RTL sidebar pinned with max-lg off-canvas transforms and exposes quick light/dark switching", async () => {
    const { DEFAULT_UI_PREFS, UI_PREFS_STORAGE_KEY, saveAndApplyUiPreferences } =
      await import("@/lib/appearance-prefs");
    try {
      saveAndApplyUiPreferences({ ...DEFAULT_UI_PREFS, themeMode: "dark", themeColor: "blue" });
      const { container } = render(<AppShell>محتوى</AppShell>, { wrapper: I18nProvider });

      const aside = container.querySelector("aside#erp-navigation");
      expect(aside).not.toBeNull();
      expect(aside?.className).toContain("max-lg:ltr:-translate-x-full");
      expect(aside?.className).toContain("max-lg:rtl:translate-x-full");
      expect(aside?.className).toContain("lg:translate-x-0");
      expect(aside?.className).not.toMatch(/(?:^|\s)rtl:translate-x-full(?:\s|$)/);

      fireEvent.click(screen.getByRole("button", { name: "تخصيص المظهر وتفضيلات العرض" }));
      const lightBtn = screen.getByRole("button", { name: "فاتح" });
      const darkBtn = screen.getByRole("button", { name: "داكن" });
      expect(darkBtn).toHaveAttribute("aria-pressed", "true");

      fireEvent.click(lightBtn);
      expect(lightBtn).toHaveAttribute("aria-pressed", "true");
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(document.documentElement.getAttribute("data-theme-mode")).toBe("light");

      act(() => {
        saveAndApplyUiPreferences({
          ...DEFAULT_UI_PREFS,
          themeMode: "dark",
          themeColor: "violet",
        });
      });
      expect(screen.getByRole("button", { name: "داكن" })).toHaveAttribute("aria-pressed", "true");
      expect(document.documentElement.getAttribute("data-theme-color")).toBe("violet");
    } finally {
      localStorage.removeItem(UI_PREFS_STORAGE_KEY);
      document.documentElement.classList.remove("dark");
      document.documentElement.removeAttribute("data-theme-color");
      document.documentElement.removeAttribute("data-theme-mode");
      document.documentElement.removeAttribute("data-table-density");
    }
  });
});
