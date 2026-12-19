import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { DashboardSearch } from "@/components/DashboardSearch";
import {
  pageSearchResults,
  rankSearchResults,
  recordSearchFilters,
  type SearchResult,
} from "@/lib/dashboard-search";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboard-record-search", () => ({ searchRecordSource: lookup }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search,
    ...props
  }: {
    children: ReactNode;
    to: string;
    search?: Record<string, string>;
  }) => (
    <a href={to + (search ? "?" + new URLSearchParams(search).toString() : "")} {...props}>
      {children}
    </a>
  ),
}));

it("understands Arabic numbers, ranks exact document numbers first, and matches Arabic spelling variants", () => {
  const rows: SearchResult[] = [
    {
      id: "partial",
      kind: "sale",
      category: "invoices",
      title: "فاتورة بيع ١٢٥",
      identifiers: ["125"],
    },
    {
      id: "exact",
      kind: "sale",
      category: "invoices",
      title: "فاتورة بيع ١٢",
      identifiers: ["12"],
    },
  ];
  expect(rankSearchResults(rows, "۱۲").map((row) => row.id)).toEqual(["exact", "partial"]);
  const pages = pageSearchResults([
    { id: "pos", label: "نقطة البيع", to: "/sales/pos", icon: "ShoppingCart", group: "sales" },
  ]);
  expect(rankSearchResults(pages, "نُقطَة بيع")[0]?.id).toBe("pos");
  expect(
    rankSearchResults(
      [{ id: "supplier", kind: "supplier", category: "suppliers", title: "مؤسسة النور" }],
      "موسسه النور",
    )[0]?.id,
  ).toBe("supplier");
  expect(recordSearchFilters("احمد", ["name"])[0]).toContain("name.ilike.*أحمد*");
  expect(recordSearchFilters("#١٢_,", ["display_number"], true)).toEqual([
    "number.eq.12,display_number.ilike.*12*",
  ]);
});

it("filters remote sources by permission and opens the matching document", async () => {
  lookup.mockReset().mockResolvedValue([
    {
      id: "sale-id",
      kind: "sale",
      category: "invoices",
      title: "فاتورة بيع #12",
      identifiers: ["12"],
    },
  ]);
  render(
    <DashboardSearch
      shortcuts={[]}
      products={[]}
      inventoryLoading={false}
      userId="fixture-user"
      canPage={(page) => ["sales", "documents_review"].includes(page)}
      canField={() => false}
    />,
  );
  const search = screen.getByRole("search");
  fireEvent.change(within(search).getByRole("textbox"), { target: { value: "فاتورة ١٢" } });
  const result = await screen.findByRole("link", { name: "فاتورة بيع #12" });
  expect(
    new URL(result.getAttribute("href")!, "https://example.test").searchParams.get("documentId"),
  ).toBe("sale-id");
  expect(lookup).toHaveBeenCalledExactlyOnceWith("sales", "12", expect.any(AbortSignal));
  expect(screen.queryByRole("button", { name: "الموردون" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "صفحات التطبيق" }));
  await waitFor(() => expect(result).not.toBeInTheDocument());
  expect(lookup).toHaveBeenCalledTimes(1);
});
