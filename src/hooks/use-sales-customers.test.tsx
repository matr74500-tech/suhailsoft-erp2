import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSalesCustomers } from "./use-sales-customers";

const fixture = vi.hoisted(() => ({
  owner: "seller",
  allowed: true,
  read: vi.fn(),
  write: vi.fn(),
  query: vi.fn(),
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({ session: { user: { id: fixture.owner } }, canPage: () => fixture.allowed }),
}));
vi.mock("@/lib/offline/inventory-cache", () => ({
  getPrivateSnapshot: fixture.read,
  savePrivateSnapshot: fixture.write,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        limit: async () => ({
          data: null,
          error: {
            code: "PGRST205",
            message: "Could not find the table 'public.branches' in the schema cache",
          },
        }),
        eq: () => query,
        order: () => query,
        abortSignal: fixture.query,
      };
      return query;
    },
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("prepares the sales lookup for offline and does not expose another account's customers", async () => {
  const customers = [{ id: "c1", name: "عميل الاختبار", balance_yer: 80 }];
  fixture.query.mockResolvedValue({ data: customers, error: null });
  fixture.read.mockImplementation(async (uid: string) => (uid === "seller" ? customers : null));
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  const { result, rerender } = renderHook(useSalesCustomers);
  await waitFor(() => expect(result.current.customers).toEqual(customers));
  expect(fixture.write).toHaveBeenCalledWith("seller", "sales-customer-lookup", customers);

  online.mockReturnValue(false);
  act(() => window.dispatchEvent(new Event("offline")));
  await waitFor(() => expect(result.current.offline).toBe(true));
  expect(result.current.customers).toEqual(customers);
  expect(fixture.query).toHaveBeenCalledTimes(1);

  fixture.owner = "another-seller";
  rerender();
  await waitFor(() => expect(result.current.missingOffline).toBe(true));
  expect(result.current.customers).toEqual([]);

  fixture.owner = "seller";
  fixture.allowed = false;
  rerender();
  expect(result.current.customers).toEqual([]);
  expect(fixture.read.mock.calls.map(([id]) => id)).toEqual(["seller", "another-seller"]);
});
