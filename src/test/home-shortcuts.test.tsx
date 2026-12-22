import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
const fixture = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ error: null })) }));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "u" } },
    canAction: () => true,
    canPage: (page: string) => ["dashboard", "sales", "settings"].includes(page),
    can: () => false,
  }),
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/SettingsNav", () => ({ SettingsNav: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }),
    }),
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: vi.fn(),
    rpc: fixture.rpc,
  },
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({
    children,
    value,
    onValueChange,
    disabled,
  }: {
    children: ReactNode;
    value: string;
    onValueChange?: (v: string) => void;
    disabled: boolean;
  }) => (
    <select value={value} disabled={disabled} onChange={(e) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectGroup: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectLabel: () => null,
  SelectItem: ({ children, value }: { children: ReactNode; value: string }) => (
    <option value={value}>{children}</option>
  ),
}));
import { Route } from "@/routes/home_shortcuts";
it("adds a permitted shortcut from the grouped catalog", async () => {
  const Page = Route.options.component!;
  render(<Page />);
  await screen.findByText("لا توجد اختصارات محفوظة. اضغط «إضافة اختصار» لإنشاء واحد جديد.");
  fireEvent.click(screen.getByRole("button", { name: "إضافة اختصار" }));
  const selects = screen.getAllByRole("combobox");
  expect(selects[0]).toHaveTextContent("نقطة البيع");
  expect(selects[0]).not.toHaveTextContent("النسخ الاحتياطي");
  fireEvent.change(selects[0]!, { target: { value: "/sales/pos" } });
  fireEvent.change(screen.getByLabelText("العنوان"), { target: { value: "الكاشير" } });
  fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
  await waitFor(() =>
    expect(fixture.rpc).toHaveBeenCalledWith(
      "add_home_shortcut",
      expect.objectContaining({ _page_path: "/sales/pos", _label: "الكاشير" }),
    ),
  );
  expect(screen.queryByLabelText("العنوان")).not.toBeInTheDocument();
});
