import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  user: "user-a",
  sessions: {
    "user-a": { user: { id: "user-a" } },
    "user-b": { user: { id: "user-b" } },
  } as Record<string, { user: { id: string } }>,
  requests: 0,
  channelCount: 0,
  onChange: null as null | (() => void),
  nextProducts: [{ id: "a", name: "صنف أول" }],
  shelves: [] as { product_id: string; warehouse_id: string; shelf: string; quantity: number }[],
  pending: null as null | Promise<{ data: unknown; error: null }>,
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({ session: fixture.sessions[fixture.user], loading: false }),
}));
vi.mock("@/lib/offline/inventory-cache", () => ({
  peekInventorySnapshot: vi.fn(async () => ({ snapshot: null, error: null })),
  saveInventorySnapshot: vi.fn(async () => {}),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: () => {
      fixture.requests++;
      const query = {
        order: () => query,
        range: async (from: number, to: number) => {
          const data = (await fixture.pending)?.data ?? fixture.nextProducts;
          if (!Array.isArray(data)) throw new Error();
          return { data: data.slice(from, to + 1), count: data.length, error: null };
        },
      };
      return query;
    },
    from: (table: string) => {
      const query = {
        range: (from: number) =>
          Promise.resolve(
            table === "shelf_stock"
              ? {
                  data: fixture.shelves.slice(from, from + 1),
                  count: fixture.shelves.length,
                  error: null,
                }
              : { data: [], count: 0, error: null },
          ),
        select: () => query,
        limit: async () => ({
          data: null,
          error: {
            code: "PGRST205",
            message: "Could not find the table 'public.branches' in the schema cache",
          },
        }),
        order: () => query,
        eq: () => query,
        maybeSingle: () => query,
        then: (resolve: (v: unknown) => void) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return query;
    },
    channel: () => {
      fixture.channelCount++;
      const channel = {
        on: (_type: string, filter: { table: string }, cb: () => void) => {
          if (filter.table === "products") fixture.onChange = cb;
          return channel;
        },
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));

import { useInventory } from "./use-inventory";
import { InventoryProvider } from "./inventory-provider";

function Item({ label }: { label: string }) {
  const { products, loading, reload } = useInventory();
  return (
    <div>
      <span>
        {label}: {loading ? "loading" : products.map((p) => p.name).join(",")}
      </span>
      <button onClick={() => void reload()}>تحديث {label}</button>
    </div>
  );
}
function Page({ children }: { children: ReactNode }) {
  return <InventoryProvider>{children}</InventoryProvider>;
}

function Shelves() {
  const { shelfStock, loading } = useInventory();
  return <div>{loading ? "loading" : shelfStock.map((row) => row.shelf).join(",")}</div>;
}

describe("shared inventory navigation", () => {
  beforeEach(() => {
    fixture.user = "user-a";
    fixture.requests = 0;
    fixture.channelCount = 0;
    fixture.pending = null;
    fixture.nextProducts = [{ id: "a", name: "صنف أول" }];
    fixture.shelves = [];
    fixture.onChange = null;
  });
  afterEach(() => vi.useRealTimers());

  it("loads once for multiple consumers, keeps data on navigation, and refreshes on changes", async () => {
    const view = render(
      <Page>
        <Item label="screen1" />
        <Item label="screen2" />
      </Page>,
    );
    await screen.findByText("screen1: صنف أول");
    expect(fixture.requests).toBe(1);
    expect(fixture.channelCount).toBe(1);
    view.rerender(
      <Page>
        <Item label="screen3" />
      </Page>,
    );
    expect(screen.getByText("screen3: صنف أول")).toBeInTheDocument();
    expect(fixture.requests).toBe(1);

    fixture.nextProducts = [{ id: "b", name: "صنف محدث" }];
    act(() => fixture.onChange?.());
    await screen.findByText("screen3: صنف محدث");
    expect(fixture.requests).toBe(2);
    fixture.nextProducts = [{ id: "c", name: "بعد الاتصال" }];
    act(() => window.dispatchEvent(new Event("online")));
    await screen.findByText("screen3: بعد الاتصال");
    expect(fixture.requests).toBe(3);
  });

  it("loads all shelf balances when the server returns smaller pages", async () => {
    fixture.shelves = [
      { product_id: "a", warehouse_id: "w", shelf: "أول", quantity: 1 },
      { product_id: "a", warehouse_id: "w", shelf: "ثان", quantity: 2 },
    ];
    render(
      <Page>
        <Shelves />
      </Page>,
    );
    expect(await screen.findByText("أول,ثان")).toBeInTheDocument();
  });

  it("clears the prior account immediately on account change", async () => {
    const view = render(
      <Page>
        <Item label="screen" />
      </Page>,
    );
    await screen.findByText("screen: صنف أول");
    fixture.user = "user-b";
    let finish!: (result: { data: unknown; error: null }) => void;
    fixture.pending = new Promise((resolve) => {
      finish = resolve;
    });
    view.rerender(
      <Page>
        <Item label="screen" />
      </Page>,
    );
    expect(screen.queryByText("screen: صنف أول")).not.toBeInTheDocument();
    expect(screen.getByText("screen: loading")).toBeInTheDocument();
    await act(async () => finish({ data: [{ id: "b", name: "صنف آخر" }], error: null }));
    expect(await screen.findByText("screen: صنف آخر")).toBeInTheDocument();
  });

  it("ignores a previous user's response that finishes after an account switch", async () => {
    let finish!: (result: { data: unknown; error: null }) => void;
    fixture.pending = new Promise((resolve) => {
      finish = resolve;
    });
    const view = render(
      <Page>
        <Item label="screen" />
      </Page>,
    );
    await waitFor(() => expect(fixture.requests).toBe(1));
    fixture.user = "user-b";
    fixture.pending = null;
    fixture.nextProducts = [{ id: "b", name: "بيانات الحساب الثاني" }];
    view.rerender(
      <Page>
        <Item label="screen" />
      </Page>,
    );
    await screen.findByText("screen: بيانات الحساب الثاني");
    await act(async () => finish({ data: [{ id: "a", name: "بيانات قديمة" }], error: null }));
    expect(screen.queryByText("screen: بيانات قديمة")).not.toBeInTheDocument();
    expect(screen.getByText("screen: بيانات الحساب الثاني")).toBeInTheDocument();
  });

  it("coalesces simultaneous refreshes and waits for the last refresh", async () => {
    render(
      <Page>
        <Item label="screen" />
      </Page>,
    );
    await screen.findByText("screen: صنف أول");
    let finish!: (result: { data: unknown; error: null }) => void;
    fixture.pending = new Promise((resolve) => {
      finish = resolve;
    });
    act(() => screen.getByRole("button", { name: "تحديث screen" }).click());
    act(() => screen.getByRole("button", { name: "تحديث screen" }).click());
    expect(fixture.requests).toBe(2);
    fixture.pending = null;
    fixture.nextProducts = [{ id: "b", name: "نتيجة أخيرة" }];
    await act(async () => finish({ data: [{ id: "old", name: "قديم" }], error: null }));
    await waitFor(() => expect(screen.getByText("screen: نتيجة أخيرة")).toBeInTheDocument());
    expect(fixture.requests).toBe(3);
  });
});
