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
it("renders main module portals linking to dedicated section pages, direct shortcuts, and instant search", () => {
  const Dashboard = Route.options.component!;
  render(<Dashboard />);
  const modulesSection = screen.getByRole("region", { name: "الأقسام الرئيسية" });
  expect(modulesSection.querySelector("details")).toBeNull();
  expect(
    within(modulesSection).getByText("فتح قسم المبيعات والعملاء").closest("a"),
  ).toHaveAttribute("href", "/sections/sales");
  expect(within(modulesSection).getByText("فتح قسم الصندوق والمالية").closest("a")).toHaveAttribute(
    "href",
    "/sections/finance",
  );
  expect(within(modulesSection).getByText("نقطة البيع").closest("a")).toHaveAttribute(
    "href",
    "/sales/pos",
  );
  expect(within(modulesSection).getByText("الصندوق والإقفال").closest("a")).toHaveAttribute(
    "href",
    "/cash",
  );

  const searchInput = within(modulesSection).getByLabelText("تصفية الشاشات والعمليات");
  fireEvent.change(searchInput, { target: { value: "قائمة الدخل" } });
  expect(within(modulesSection).getByText("قائمة الدخل").closest("a")).toHaveAttribute(
    "href",
    "/accounting/income-statement",
  );
});
