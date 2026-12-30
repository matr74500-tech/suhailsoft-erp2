import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const fixture = vi.hoisted(() => ({
  allowCost: true,
  syncNow: vi.fn(),
  syncQueued: vi.fn(),
  getQueue: vi.fn(),
  clearConflict: vi.fn(),
  removeRpc: vi.fn(),
  markManual: vi.fn(),
  tableQueue: [] as Array<{
    id: string;
    table: string;
    data: Record<string, unknown>;
    createdAt: number;
  }>,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  createFileRoute: () => (options: { component?: unknown }) => ({
    options,
  }),
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/SettingsNav", () => ({
  SettingsNav: () => null,
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1" } },
    canField: (key: string) => key !== "cost" || fixture.allowCost,
    canPage: () => true,
    can: () => true,
  }),
}));

vi.mock("@/lib/offline/rpc-queue", () => ({
  getRpcQueue: fixture.getQueue,
  clearRpcConflict: fixture.clearConflict,
  markRpcManual: fixture.markManual,
  removeRpc: fixture.removeRpc,
  RPC_QUEUE_CHANGED: "offline-rpc-queue-changed",
  rpcBackoffDelayMs: () => 4000,
  rpcShouldAutoRetry: (attempts: number) => attempts < 6,
}));

vi.mock("@/lib/offline/rpc-sync", () => ({
  syncQueuedRpc: fixture.syncQueued,
}));

vi.mock("@/lib/offline/store", () => ({
  getQueue: () => fixture.tableQueue,
}));

vi.mock("@/lib/offline/sync-manager", () => ({
  removeMainQueueItem: vi.fn(),
  syncMainQueueItem: vi.fn(),
  triggerSyncNow: fixture.syncNow,
  subscribeToSync: () => () => {},
  getSyncState: () => ({
    isSyncing: false,
    lastSyncAt: 0,
    consecutiveFailures: 0,
    onlineListenerAttached: true,
  }),
}));

vi.mock("@/lib/offline/useSyncManager", () => ({
  useSyncManager: () => ({
    isSyncing: false,
    lastSyncAt: 0,
    consecutiveFailures: 0,
    onlineListenerAttached: true,
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import { Route } from "@/routes/settings/sync-center";

const SyncCenterPage = Route.options.component as () => ReactNode;

describe("SyncCenterPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    fixture.allowCost = true;
    fixture.tableQueue = [];
    fixture.syncNow.mockResolvedValue({
      rpcSynced: 1,
      rpcRemaining: 0,
      rpcErrors: [],
      mainSynced: 0,
      mainRemaining: 0,
      mainErrors: [],
    });
    fixture.syncQueued.mockResolvedValue({ synced: 1, remaining: 0, errors: [], failedIds: [] });
    fixture.getQueue.mockResolvedValue([
      {
        id: "op-sale",
        name: "post_sale_offline",
        args: { _id: "sale-123", _customer_name: "سعيد", _total: 320 },
        createdAt: 1000,
        attempts: 0,
        ownerId: "user-1",
      },
      {
        id: "op-conflict",
        name: "save_product_offline",
        args: { _id: "prod-1" },
        createdAt: 2000,
        attempts: 1,
        ownerId: "user-1",
        conflict: {
          local: { name: "سماعة محدثة", price: 50, cost: 32 },
          server: { name: "سماعة قديمة", price: 45, cost: 30 },
          serverUpdatedAt: "2026-12-30T10:00:00.000Z",
        },
      },
    ]);
  });

  it("renders summary metrics, conflict comparison table, and filters cleanly", async () => {
    render(<SyncCenterPage />);

    expect(await screen.findByText("ترحيل فاتورة بيع")).toBeInTheDocument();
    expect(screen.getByText("سماعة محدثة")).toBeInTheDocument();
    expect(screen.getByText("سماعة قديمة")).toBeInTheDocument();
    expect(screen.getByText("32")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /تعارضات البيانات/ }));
    expect(screen.queryByText("ترحيل فاتورة بيع")).not.toBeInTheDocument();
    expect(screen.getByText("حفظ بيانات صنف")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /الكل/ }));
    fireEvent.click(screen.getByRole("button", { name: "اعتماد تعديلي" }));
    await waitFor(() => {
      expect(fixture.clearConflict).toHaveBeenCalledWith("op-conflict", "user-1");
      expect(fixture.syncQueued).toHaveBeenCalledWith({ forceIds: ["op-conflict"] });
    });
  });

  it("hides restricted cost fields in conflict table when permission is denied", async () => {
    fixture.allowCost = false;
    render(<SyncCenterPage />);

    await screen.findByText("سماعة محدثة");
    expect(screen.queryByText("32")).not.toBeInTheDocument();
    expect(screen.queryByText("30")).not.toBeInTheDocument();
  });

  it("triggers Sync All action and renders clean empty state when queue is empty", async () => {
    render(<SyncCenterPage />);
    await screen.findByText("ترحيل فاتورة بيع");

    fireEvent.click(screen.getByRole("button", { name: "مزامنة الكل الآن" }));
    await waitFor(() => expect(fixture.syncNow).toHaveBeenCalledTimes(1));

    fixture.getQueue.mockResolvedValue([]);
    render(<SyncCenterPage />);
    expect(
      await screen.findByText("جميع العمليات متزامنة ولا توجد مهام معلّقة"),
    ).toBeInTheDocument();
  });
});
