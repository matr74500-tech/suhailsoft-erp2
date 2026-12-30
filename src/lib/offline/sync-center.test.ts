import { beforeEach, describe, expect, it } from "vitest";
import type { QueuedRpc } from "./rpc-queue";
import type { PendingItem } from "./store";
import {
  buildConflictDiffRows,
  buildOfflineQueueBackupPayload,
  clearSyncHistory,
  computeSyncQueueStats,
  describeRpcOperation,
  filterSyncQueueEntries,
  normalizeSyncQueue,
  readSyncHistory,
  recordSyncHistory,
} from "./sync-center";

const baseRpc = (overrides: Partial<QueuedRpc>): QueuedRpc => ({
  id: "rpc-1",
  name: "post_sale_offline",
  args: { _id: "inv-12345678", _customer_name: "أحمد علي", _total: 450 },
  createdAt: 1000,
  attempts: 0,
  ownerId: "user-1",
  ...overrides,
});

const baseTableItem = (overrides: Partial<PendingItem>): PendingItem => ({
  id: "tbl-1",
  table: "customers",
  data: { name: "مؤسسة النور", balance: 1200 },
  createdAt: 2000,
  ...overrides,
});

describe("sync-center pure helpers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("describes Arabic titles and categories for offline operations", () => {
    const sale = describeRpcOperation("post_sale_offline");
    expect(sale.title).toBe("ترحيل فاتورة بيع");
    expect(sale.category).toBe("sales");

    const stock = describeRpcOperation("set_stock_batch_offline");
    expect(stock.title).toBe("اعتماد جرد دفعة أصناف");
    expect(stock.category).toBe("inventory");
  });

  it("scopes queued RPCs to the signed-in owner and merges table items chronologically", () => {
    const entries = normalizeSyncQueue(
      [
        baseRpc({ id: "mine", ownerId: "user-1", createdAt: 3000 }),
        baseRpc({ id: "theirs", ownerId: "user-2", createdAt: 500 }),
      ],
      [baseTableItem({ id: "tbl-early", createdAt: 1500 })],
      "user-1",
    );

    expect(entries.map((e) => e.id)).toEqual(["tbl-early", "mine"]);
    expect(entries[1]?.summary).toContain("أحمد علي");
    expect(entries[1]?.reference).toBe("inv-1234");
  });

  it("computes status counts and supports status + search filtering", () => {
    const entries = normalizeSyncQueue(
      [
        baseRpc({ id: "ready-1", attempts: 0 }),
        baseRpc({
          id: "conflict-1",
          name: "save_product_offline",
          conflict: {
            local: { name: "شاحن" },
            server: { name: "شاحن قديم" },
            serverUpdatedAt: null,
          },
        }),
        baseRpc({ id: "stock-1", stockConflict: true }),
        baseRpc({ id: "manual-1", status: "manual" }),
        baseRpc({ id: "max-1", attempts: 6 }),
      ],
      [],
      "user-1",
    );

    const stats = computeSyncQueueStats(entries);
    expect(stats).toEqual({
      total: 5,
      ready: 1,
      retrying: 0,
      conflicts: 1,
      stockConflicts: 1,
      manual: 1,
      maxAttempts: 1,
      attentionNeeded: 4,
    });

    expect(filterSyncQueueEntries(entries, "conflicts", "").map((e) => e.id)).toEqual([
      "conflict-1",
    ]);
    expect(filterSyncQueueEntries(entries, "stock", "").map((e) => e.id)).toEqual(["stock-1"]);
    expect(filterSyncQueueEntries(entries, "attention", "").map((e) => e.id)).toEqual([
      "conflict-1",
      "stock-1",
      "manual-1",
      "max-1",
    ]);
    expect(filterSyncQueueEntries(entries, "all", "جرد").length).toBe(0);
    expect(filterSyncQueueEntries(entries, "all", "أحمد").length).toBe(5);
  });

  it("builds conflict diff rows while respecting field permissions", () => {
    const rows = buildConflictDiffRows(
      {
        local: { name: "شاي أحمر", price: 15, cost: 10 },
        server: { name: "شاي أخضر", price: 15, cost: 12 },
        serverUpdatedAt: "2026-12-30T10:00:00Z",
      },
      (field) => field !== "cost",
    );

    expect(rows.map((r) => r.field)).toEqual(["name", "price"]);
    expect(rows[0]).toMatchObject({ label: "الاسم", changed: true });
    expect(rows[1]).toMatchObject({ label: "سعر البيع", changed: false });
  });

  it("serializes a valid JSON backup payload and manages bounded per-user sync history", () => {
    const entries = normalizeSyncQueue([baseRpc({ id: "op-1" })], [], "user-1");
    const json = buildOfflineQueueBackupPayload(entries, "user-1");
    const parsed = JSON.parse(json) as { count: number; operations: Array<{ id: string }> };
    expect(parsed.count).toBe(1);
    expect(parsed.operations[0]?.id).toBe("op-1");

    recordSyncHistory("user-1", {
      operationId: "op-1",
      title: "ترحيل فاتورة بيع",
      categoryLabel: "المبيعات والعملاء",
      summary: "أحمد علي",
      outcome: "synced",
    });
    const history = readSyncHistory("user-1");
    expect(history).toHaveLength(1);
    expect(history[0]?.outcomeLabel).toBe("تمت المزامنة");

    clearSyncHistory("user-1");
    expect(readSyncHistory("user-1")).toEqual([]);
  });
});
