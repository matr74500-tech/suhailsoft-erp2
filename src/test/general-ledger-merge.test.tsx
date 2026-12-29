import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { LanguageContext } from "@/lib/i18n";

const fixture = vi.hoisted(() => ({
  search: { page: 2, from: "", to: "", account: "", account_type: "" },
  ranges: [] as number[][],
  accountFilters: [] as string[][],
}));
const ar: Record<string, string> = {
  noMatching: "لا توجد قيود تطابق معايير الفلترة",
};
const ctxValue = {
  language: "ar" as const,
  setLanguage: () => {},
  dir: "rtl" as const,
  toggleLanguage: () => {},
  t: (k: string) => ar[k] ?? k,
};
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component?: unknown }) => ({
    options,
    useSearch: () => fixture.search,
  }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({ session: { user: { id: "user-1" } } }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "accounts") {
        const accounts = {
          select: () => accounts,
          order: () => accounts,
          range: async (from: number) => ({
            data: [
              { id: "1", code: "101", name_ar: "النقد", name_en: "Cash", account_type: "asset" },
              {
                id: "2",
                code: "201",
                name_ar: "التزام",
                name_en: "Liability",
                account_type: "liability",
              },
            ]
              .reverse()
              .slice(from, from + 1),
            count: 2,
            error: null,
          }),
        };
        return accounts;
      }
      const query = {
        select: () => query,
        order: () => query,
        range: (from: number, to: number) => {
          fixture.ranges.push([from, to]);
          return query;
        },
        gte: () => query,
        lte: () => query,
        eq: () => query,
        in: (_column: string, codes: string[]) => {
          fixture.accountFilters.push(codes);
          return query;
        },
        then: (resolve: (value: unknown) => void) =>
          Promise.resolve({ data: [], count: 42, error: null }).then(resolve),
      };
      return query;
    },
  },
}));
import { Route } from "@/routes/accounting/general-ledger";
const GeneralLedgerPage = Route.options.component!;

beforeEach(() => {
  fixture.search = { page: 2, from: "", to: "", account: "", account_type: "" };
  fixture.ranges.length = 0;
  fixture.accountFilters.length = 0;
});

it("loads the requested page once and filters by the selected account type", async () => {
  const view = render(
    <LanguageContext.Provider value={ctxValue}>
      <GeneralLedgerPage />
    </LanguageContext.Provider>,
  );
  await screen.findByText("لا توجد قيود تطابق معايير الفلترة");
  await waitFor(() => expect(fixture.ranges).toEqual([[20, 39]]));
  view.rerender(
    <LanguageContext.Provider value={ctxValue}>
      <GeneralLedgerPage />
    </LanguageContext.Provider>,
  );
  expect(fixture.ranges).toHaveLength(1);
  fixture.search = { ...fixture.search, page: 1, account_type: "asset" };
  view.rerender(<GeneralLedgerPage />);
  await waitFor(() => expect(fixture.accountFilters).toEqual([["101"]]));
  expect(fixture.ranges).toEqual([
    [20, 39],
    [0, 19],
  ]);
});
