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
it("groups dashboard destinations, opens selected groups, and preserves finance links", () => {
  const Dashboard = Route.options.component!;
  render(<Dashboard />);
  const summary = screen.getByText("المبيعات والعملاء", { selector: "summary" });
  expect(summary.parentElement).not.toHaveAttribute("open");
  fireEvent.click(summary);
  expect(summary.parentElement).toHaveAttribute("open");
  expect(within(summary.parentElement!).getByRole("link", { name: "نقطة البيع" })).toHaveAttribute(
    "href",
    "/sales/pos",
  );
  fireEvent.mouseDown(screen.getByRole("tab", { name: "الصندوق والمالية" }), { button: 0 });
  const finance = screen.getByText("الصندوق والمالية", { selector: "summary" });
  expect(finance.parentElement).toHaveAttribute("open");
  expect(
    within(finance.parentElement!).getByRole("link", { name: "الصندوق والإقفال" }),
  ).toHaveAttribute("href", "/cash");
});
