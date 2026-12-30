import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: null,
    username: "تجريبي",
    canPage: () => true,
    canField: () => true,
    can: () => true,
  }),
}));
vi.mock("@/hooks/use-home-shortcuts", () => ({
  useHomeShortcuts: () => ({ shortcuts: [], reload: vi.fn() }),
}));
vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: [],
    warehouses: [],
    reorders: [],
    loading: false,
    qty: () => 0,
    reload: vi.fn(),
  }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
import { Route } from "@/routes/index";
it("renders top icon buttons, section tabs, direct shortcuts, and instant search without bottom section cards", () => {
  const Dashboard = Route.options.component!;
  render(<Dashboard />);
  expect(screen.queryByRole("region", { name: "الأقسام الرئيسية" })).not.toBeInTheDocument();

  const quickBar = screen.getByRole("region", { name: "الاختصارات والتبويبات" });
  const iconNav = within(quickBar).getByRole("navigation", { name: "اختصارات سريعة" });
  expect(within(iconNav).getByRole("link", { name: /^فاتورة بيع/ })).toHaveAttribute(
    "href",
    "/sales/pos",
  );
  expect(within(iconNav).getByRole("link", { name: /^سند قبض/ })).toHaveAttribute(
    "href",
    "/customers",
  );
  expect(within(iconNav).getByRole("link", { name: /^المرتجعات والمردودات/ })).toHaveAttribute(
    "href",
    "/returns",
  );
  expect(within(iconNav).getByRole("link", { name: /^المصروفات/ })).toHaveAttribute(
    "href",
    "/expenses",
  );
  expect(within(iconNav).getByRole("link", { name: /^الكشوفات/ })).toHaveAttribute(
    "href",
    "/account_statements",
  );
  expect(within(iconNav).getAllByRole("link")).toHaveLength(8);
  const dailyPanel = within(quickBar).getByRole("tabpanel", { name: "العمليات اليومية" });
  expect(within(dailyPanel).getByText("المصروفات").closest("a")).toHaveAttribute(
    "href",
    "/expenses",
  );

  fireEvent.click(within(quickBar).getByRole("tab", { name: "المبيعات والعملاء" }));
  expect(within(quickBar).getByText("فتح قسم المبيعات والعملاء").closest("a")).toHaveAttribute(
    "href",
    "/sections/sales",
  );
  expect(within(quickBar).getByText("نقطة البيع").closest("a")).toHaveAttribute(
    "href",
    "/sales/pos",
  );

  fireEvent.click(within(quickBar).getByRole("tab", { name: "الصندوق والمالية" }));
  expect(within(quickBar).getByText("فتح قسم الصندوق والمالية").closest("a")).toHaveAttribute(
    "href",
    "/sections/finance",
  );
  expect(within(quickBar).getByText("الصندوق والإقفال").closest("a")).toHaveAttribute(
    "href",
    "/cash",
  );
  expect(within(quickBar).getByText("بداية الوردية والمناوبة").closest("a")).toHaveAttribute(
    "href",
    "/cash",
  );

  const shiftShortcut = screen.getByRole("link", { name: /بداية الوردية \/ تبديل المستلم/ });
  expect(shiftShortcut).toHaveAttribute("href", "/cash");

  const searchInput = within(quickBar).getByLabelText("تصفية الشاشات والعمليات");
  fireEvent.change(searchInput, { target: { value: "قائمة الدخل" } });
  expect(within(quickBar).getByText("قائمة الدخل").closest("a")).toHaveAttribute(
    "href",
    "/accounting/income-statement",
  );
});
