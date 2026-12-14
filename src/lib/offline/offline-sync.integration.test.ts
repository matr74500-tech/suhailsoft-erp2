import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearRpcConflict,
  enqueueRpc,
  getAllowedRpcNames,
  getRpcQueue,
  removeRpc,
} from "@/lib/offline/rpc-queue";
import { syncQueuedRpc } from "@/lib/offline/rpc-sync";
import { wipeInventoryCache } from "@/lib/offline/inventory-cache";
import { queueNewSale } from "@/lib/sales-documents";

// --- Supabase fake (record calls, control session + server state) ---
const rpcCalls: Array<{ name: string; args: unknown }> = [];
const allowedRpcNames = new Set([
  "save_sale_draft_offline",
  "post_sale_offline",
  "save_product_offline",
  "set_stock_offline",
  "set_stock_batch_offline",
  "transfer_shelf_stock_offline",
]);
let sessionUserId: string | null = null;
let serverProduct: Record<string, unknown> | null = null;
let rejectSaleDraft = false;
let rejectProductLookup = false;
let shortage = false;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: sessionUserId ? { user: { id: sessionUserId } } : null },
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          data:
            table === "offline_rpc_allowlist"
              ? [...allowedRpcNames].map((rpc_name) => ({ rpc_name }))
              : null,
          maybeSingle: async () => ({ data: null, error: null }),
          single: async () => ({
            data:
              table === "offline_rpc_allowlist"
                ? [...allowedRpcNames].map((rpc_name) => ({ rpc_name }))
                : null,
          }),
        }),
      }),
      upsert: async () => ({}),
    }),
    rpc(name: string, args: unknown) {
      if (!this.auth) throw new Error("Supabase RPC must retain its client");
      // Products are read through the permission-aware lookup, not the table.
      if (name === "visible_products") {
        return {
          eq: async (column: string, id: string) => {
            expect(column).toBe("pgrst_scalar->>id");
            return rejectProductLookup
              ? { data: null, error: { message: "Server unavailable" } }
              : { data: serverProduct?.["id"] === id ? [serverProduct] : [], error: null };
          },
        };
      }
      rpcCalls.push({ name, args });
      if (shortage && name === "post_sale_offline")
        return { error: { message: "الرصيد غير كافٍ للصنف" } };
      if (name === "save_sale_draft_offline" && rejectSaleDraft) {
        return { error: { message: "Stock changed" } };
      }
      return { error: null };
    },
  },
}));

// --- Fake IndexedDB (records per db/store) ---
function installFakeIndexedDB() {
  const dbs = new Map<string, Map<string, unknown>>();
  const fire = (req: Record<string, unknown>, key: string) =>
    queueMicrotask(() => (req[key] as (() => void) | null)?.());
  const open = (name: string) => {
    const dbData = dbs.get(name) ?? new Map<string, unknown>();
    dbs.set(name, dbData);
    const store = {
      delete: (key: string) => void dbData.delete(key),
      getAllKeys: () => {
        const req: Record<string, unknown> = { result: [...dbData.keys()] };
        fire(req, "onsuccess");
        return req;
      },
    };
    const request: Record<string, unknown> = {
      objectStore: () => store,
      oncomplete: null,
      onerror: null,
    };
    fire(request, "oncomplete");
    const db = {
      close: () => {},
      transaction: () => request,
    };
    const openReq: Record<string, unknown> = {
      result: db,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
    };
    fire(openReq, "onsuccess");
    return openReq;
  };
  vi.stubGlobal("indexedDB", { open });
  return dbs;
}

beforeEach(() => {
  localStorage.clear();
  rpcCalls.length = 0;
  serverProduct = null;
  sessionUserId = "user-1";
  rejectSaleDraft = false;
  rejectProductLookup = false;
  shortage = false;
  vi.unstubAllGlobals();
});

describe("offline sync integration", () => {
  const sale = {
    warehouseId: "warehouse",
    customerId: null,
    customerName: null,
    paymentMethod: "cash",
    onCredit: false,
    documentDate: "2026-12-13",
    lines: [{ productId: "product", quantity: 2, unitPriceYer: 100 }],
  };

  it("pauses a rejected sale until explicit retry without resending the saved draft", async () => {
    await queueNewSale(sale, 1);
    shortage = true;
    await syncQueuedRpc();
    const [item] = await getRpcQueue();
    expect(item?.stockConflict).toBe(true);
    shortage = false;
    await syncQueuedRpc();
    expect(rpcCalls).toHaveLength(2);
    await syncQueuedRpc({ forceIds: [item!.id] });
    expect(rpcCalls).toHaveLength(3);
    expect(rpcCalls[1]).toEqual(rpcCalls[2]);
    expect(await getRpcQueue()).toHaveLength(0);
  });
  it("queues both sale steps together, and posts only after the queued draft succeeds", async () => {
    await queueNewSale(sale, 1);
    const [draft, post] = await getRpcQueue();
    expect(draft?.args).toMatchObject({ _paid_amount: 200, _document_date: "2026-12-13" });
    expect(post?.args["_id"]).toEqual(draft?.args["_id"]);
    expect(rpcCalls).toEqual([]);
    rejectSaleDraft = true;
    expect((await syncQueuedRpc()).synced).toBe(0);
    expect(rpcCalls.map(({ name }) => name)).toEqual(["save_sale_draft_offline"]);
    expect(await getRpcQueue()).toHaveLength(2);
    rejectSaleDraft = false;
    rejectProductLookup = false;
    expect((await syncQueuedRpc()).synced).toBe(2);
    expect(rpcCalls.map(({ name }) => name)).toEqual([
      "save_sale_draft_offline",
      "save_sale_draft_offline",
      "post_sale_offline",
    ]);
    expect(await getRpcQueue()).toHaveLength(0);
  });

  it("does not queue half a sale if the account cannot post", async () => {
    allowedRpcNames.delete("post_sale_offline");
    try {
      await expect(queueNewSale(sale, 1)).rejects.toThrow("غير مسموح");
      expect(await getRpcQueue()).toHaveLength(0);
    } finally {
      allowedRpcNames.add("post_sale_offline");
    }
  });

  it("replays an operation once when two screens request sync simultaneously", async () => {
    sessionUserId = "sync-user";
    await enqueueRpc({ id: "shared-sync", name: "post_sale_offline", args: {} });
    const [first, second] = await Promise.all([syncQueuedRpc(), syncQueuedRpc()]);
    expect(first.synced).toBe(1);
    expect(second.synced).toBe(1);
    expect(rpcCalls.filter((call) => call.name === "post_sale_offline")).toHaveLength(1);
    expect(await getRpcQueue()).toHaveLength(0);
  });

  it("keeps an empty account operation permission list empty", async () => {
    const original = [...allowedRpcNames];
    await enqueueRpc({ id: "previously-allowed-sale", name: "post_sale_offline", args: {} });
    allowedRpcNames.clear();
    try {
      expect((await getAllowedRpcNames()).size).toBe(0);
      await expect(
        enqueueRpc({ id: "denied-sale", name: "post_sale_offline", args: {} }),
      ).rejects.toThrow();
      const result = await syncQueuedRpc();
      expect(result.synced).toBe(0);
      expect(rpcCalls).toHaveLength(0);
      expect(await getRpcQueue()).toHaveLength(1);
    } finally {
      original.forEach((name) => allowedRpcNames.add(name));
    }
  });

  it("sales invoice: offline → reconnect → applied once, no duplicates", async () => {
    await enqueueRpc({
      id: "op-sale-1",
      name: "post_sale_offline",
      args: { _operation_id: "op-sale-1", _id: "inv-1", total: 100 } as never,
    });
    expect(await getRpcQueue()).toHaveLength(1);

    // "Reconnect" — sync while online: applied once
    const res = await syncQueuedRpc();
    expect(res.synced).toBe(1);
    expect(rpcCalls.filter((c) => c.name === "post_sale_offline")).toHaveLength(1);
    // Applied and removed from the queue
    expect(await getRpcQueue()).toHaveLength(0);

    // Sync again (second reconnect): nothing re-applied — no duplicate entries
    const res2 = await syncQueuedRpc();
    expect(rpcCalls.filter((c) => c.name === "post_sale_offline")).toHaveLength(1);
    expect(res2.synced).toBe(0);
  });

  it("keeps edits queued when the server version cannot be checked", async () => {
    const id = "failed-product-lookup";
    await enqueueRpc({
      id,
      name: "save_product_offline",
      args: { _id: "p1", _product: { updated_at: "2026-01-01T00:00:00Z", price: 10 } },
    });
    rejectProductLookup = true;

    const result = await syncQueuedRpc();
    expect(result).toMatchObject({ synced: 0, remaining: 1, failedIds: [id] });
    expect(result.errors.join(" ")).toContain("Server unavailable");
    expect(rpcCalls).toHaveLength(0);

    rejectProductLookup = false;
    expect(await syncQueuedRpc()).toMatchObject({ synced: 1, remaining: 0 });
  });

  it("product price/quantity conflict: server newer → conflict saved, no silent overwrite; accept local → apply; accept server → removed", async () => {
    serverProduct = { id: "p1", updated_at: "2026-01-02T00:00:00Z", price: 99, quantity: 5 };
    await enqueueRpc({
      id: "op-p1",
      name: "save_product_offline",
      args: {
        _operation_id: "op-p1",
        _id: "p1",
        _product: { id: "p1", updated_at: "2026-01-01T00:00:00Z", price: 10, quantity: 100 },
      } as never,
    });
    // Device 1 edit is based on updated_at 2026-01-01; the server moved it to 2026-01-02.
    const res = await syncQueuedRpc();
    // No silent overwrite: the RPC was not applied.
    expect(rpcCalls.filter((c) => c.name === "save_product_offline")).toHaveLength(0);
    expect(res.synced).toBe(0);

    const queue = await getRpcQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]?.conflict?.serverUpdatedAt).toBe("2026-01-02T00:00:00Z");
    expect(queue[0]?.conflict?.local["price"]).toBe(10);
    expect(queue[0]?.conflict?.server["price"]).toBe(99);
    expect(queue[0]?.conflict?.server["quantity"]).toBe(5);

    const id = queue[0]!.id;
    // User accepts their local edit → forced apply
    await clearRpcConflict(id);
    const res2 = await syncQueuedRpc({ forceIds: [id] });
    expect(rpcCalls.filter((c) => c.name === "save_product_offline")).toHaveLength(1);
    expect(res2.synced).toBe(1);
    expect(await getRpcQueue()).toHaveLength(0);

    // Alternatively: user accepts the server version → item removed, nothing applied
    await enqueueRpc({
      id: "op-p2",
      name: "save_product_offline",
      args: {
        _operation_id: "op-p2",
        _id: "p1",
        _product: { id: "p1", updated_at: "2026-01-01T00:00:00Z", price: 10 },
      } as never,
    });
    serverProduct = { id: "p1", updated_at: "2026-01-03T00:00:00Z", price: 50 };
    await syncQueuedRpc();
    expect(rpcCalls.filter((c) => c.name === "save_product_offline")).toHaveLength(1);
    await removeRpc((await getRpcQueue()).find((i) => i.id === "op-p2")!.id);
    expect((await getRpcQueue()).length).toBe(0);
  });

  it("account switching: other user's queued operations stay queued (queue isolation)", async () => {
    sessionUserId = "user-A";
    await enqueueRpc({
      id: "opA",
      name: "save_product_offline",
      args: { _operation_id: "opA", _id: "pA" } as never,
    });
    sessionUserId = "user-B";
    await enqueueRpc({
      id: "opB",
      name: "post_sale_offline",
      args: { _operation_id: "opB", _id: "inv-B" } as never,
    });

    const res = await syncQueuedRpc();
    const queue = await getRpcQueue();

    // user-B's operation applied once; user-A's stays in the queue (isolated).
    expect(queue.map((i) => i.id)).toContain("opA");
    expect(queue.map((i) => i.id)).not.toContain("opB");
    expect(rpcCalls.filter((c) => c.name === "save_product_offline")).toHaveLength(0);
    expect(rpcCalls.filter((c) => c.name === "post_sale_offline")).toHaveLength(1);
    expect(res.synced).toBe(1);
  });

  it("wipeInventoryCache is safe without browser IndexedDB", async () => {
    await expect(wipeInventoryCache("user-A")).resolves.toBeUndefined();
  });
});
