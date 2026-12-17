import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";

const auth = vi.hoisted(() => ({ userId: "test-user", allowCost: true }));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: auth.userId } },
    canField: (key: string) => key !== "cost" || auth.allowCost,
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: auth.userId } } } }) },
  },
}));

import { OfflineBanner } from "@/components/OfflineBanner";
import { OfflineQueue } from "@/components/OfflineQueue";
import { RPC_QUEUE_CHANGED } from "@/lib/offline/rpc-queue";

describe("offline storage warning", () => {
  beforeEach(() => {
    auth.userId = "test-user";
    auth.allowCost = true;
    localStorage.clear();
    localStorage.setItem("offline_rpc_queue_v1", "{broken");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("shows unreadable storage instead of an empty queue, including while offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(
      <>
        <OfflineBanner />
        <OfflineQueue />
      </>,
    );
    const warnings = await screen.findAllByText(/تعذّرت قراءة عمليات المزامنة المحلية/);
    expect(warnings).toHaveLength(2);
    expect(screen.getByRole("alert")).toHaveTextContent("احتفظ ببيانات المتصفح");
    expect(localStorage.getItem("offline_rpc_queue_v1")).toBe("{broken");
  });

  it("clears the banner only after the queue can be read again", async () => {
    render(<OfflineBanner />);
    await screen.findByText(/تعذّرت قراءة عمليات المزامنة المحلية/);
    localStorage.removeItem("offline_rpc_queue_v1");
    await act(async () => window.dispatchEvent(new Event(RPC_QUEUE_CHANGED)));
    await waitFor(() =>
      expect(screen.queryByText(/تعذّرت قراءة عمليات المزامنة المحلية/)).toBeNull(),
    );
  });

  it("hides another account's queue entries and conflict data", async () => {
    const makeItem = (id: string, ownerId: string, name: string) => ({
      id,
      ownerId,
      name,
      args: {},
      createdAt: 1,
      attempts: 0,
      conflict: { local: { name: `${ownerId}-private` }, server: {}, serverUpdatedAt: null },
    });
    localStorage.setItem(
      "offline_rpc_queue_v1",
      JSON.stringify([
        makeItem("one", "test-user", "save_customer_offline"),
        makeItem("two", "other-user", "save_supplier_offline"),
      ]),
    );
    const view = render(
      <>
        <OfflineBanner />
        <OfflineQueue />
      </>,
    );
    await screen.findAllByText("test-user-private");
    expect(screen.getByText("save_customer_offline")).toBeInTheDocument();
    expect(screen.queryByText("other-user-private")).toBeNull();
    expect(screen.queryByText("save_supplier_offline")).toBeNull();
    auth.userId = "other-user";
    view.rerender(
      <>
        <OfflineBanner />
        <OfflineQueue />
      </>,
    );
    expect(screen.getAllByText("other-user-private")).toHaveLength(2);
    expect(screen.getByText("save_supplier_offline")).toBeInTheDocument();
    expect(screen.queryByText("test-user-private")).toBeNull();
    expect(screen.queryByText("save_customer_offline")).toBeNull();
  });

  it("hides conflict costs when the current user lacks field permission", async () => {
    auth.allowCost = false;
    localStorage.setItem(
      "offline_rpc_queue_v1",
      JSON.stringify([
        {
          id: "one",
          ownerId: "test-user",
          name: "save_product_offline",
          args: {},
          createdAt: 1,
          attempts: 0,
          conflict: {
            local: { name: "item", cost: 876543 },
            server: { cost: 123456 },
            serverUpdatedAt: null,
          },
        },
      ]),
    );
    const view = render(<OfflineBanner />);
    await screen.findAllByText("item");
    expect(screen.queryByText("876543")).toBeNull();
    expect(screen.queryByText("123456")).toBeNull();
    auth.allowCost = true;
    view.rerender(<OfflineBanner />);
    expect(screen.getByText("876543")).toBeInTheDocument();
    expect(screen.getByText("123456")).toBeInTheDocument();
  });
});
