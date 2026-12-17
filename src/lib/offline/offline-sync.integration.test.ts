import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearRpcConflict,
  enqueueRpc,
  getAllowedRpcNames,
  getRpcQueue,
  markRpcManual,
  removeRpc,
} from "@/lib/offline/rpc-queue";
import { syncQueuedRpc } from "@/lib/offline/rpc-sync";
import { wipeInventoryCache } from "@/lib/offline/inventory-cache";
import { assertSaleCanBeSaved, postSaleDocument, queueNewSale } from "@/lib/sales-documents";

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
let loseFirstSaleResponse = false;
let simulatedSaleCommits = 0;
const committedOperations = new Set<string>();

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
      if (name === "post_sale_offline" && loseFirstSaleResponse) {
        loseFirstSaleResponse = false;
        committedOperations.add((args as { _operation_id: string })._operation_id);
        simulatedSaleCommits++;
        return { error: { message: "TypeError: Failed to fetch" }, status: 0 };
      }
      if (
        name === "post_sale_offline" &&
        committedOperations.has((args as { _operation_id: string })._operation_id)
      )
        return { error: null };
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
  loseFirstSaleResponse = false;
  simulatedSaleCommits = 0;
  committedOperations.clear();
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

  it.each(["{broken", "", "{}", '[{"id":"missing-fields"}]'])(
    "preserves an unreadable fallback queue and blocks posting or replay (%s)",
    async (raw) => {
      localStorage.setItem("offline_rpc_queue_v1", raw);
      await expect(getRpcQueue()).rejects.toThrow("تعذّرت قراءة عمليات المزامنة");
      await expect(enqueueRpc({ id: "new", name: "post_sale_offline", args: {} })).rejects.toThrow(
        "تعذّرت قراءة عمليات المزامنة",
      );
      await expect(postSaleDocument("sale", undefined, "user-1")).rejects.toThrow(
        "تعذّرت قراءة عمليات المزامنة",
      );
      await expect(syncQueuedRpc()).rejects.toThrow("تعذّرت قراءة عمليات المزامنة");
      await expect(removeRpc("old")).rejects.toThrow("تعذّرت قراءة عمليات المزامنة");
      expect(localStorage.getItem("offline_rpc_queue_v1")).toBe(raw);
      expect(rpcCalls).toEqual([]);
    },
  );

  it("does not treat blocked local storage as an empty queue", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("access denied", "SecurityError");
    });
    try {
      await expect(getRpcQueue()).rejects.toThrow("تعذّرت قراءة عمليات المزامنة");
      await expect(postSaleDocument("sale", undefined, "user-1")).rejects.toThrow(
        "تعذّرت قراءة عمليات المزامنة",
      );
      expect(rpcCalls).toEqual([]);
    } finally {
      getItem.mockRestore();
    }
  });

  it("does not hide an IndexedDB read error behind an empty fallback queue", async () => {
    const close = vi.fn();
    vi.stubGlobal("indexedDB", {
      open: () => {
        const openRequest: Record<string, unknown> = {
          result: {
            close,
            transaction: () => ({
              objectStore: () => ({
                getAll: () => {
                  const readRequest: Record<string, unknown> = { error: new Error("read failed") };
                  queueMicrotask(() => (readRequest["onerror"] as () => void)());
                  return readRequest;
                },
              }),
            }),
          },
        };
        queueMicrotask(() => (openRequest["onsuccess"] as () => void)());
        return openRequest;
      },
    });
    await expect(getRpcQueue()).rejects.toThrow("تعذّرت قراءة عمليات المزامنة");
    expect(close).toHaveBeenCalledOnce();
    await expect(syncQueuedRpc()).rejects.toThrow("تعذّرت قراءة عمليات المزامنة");
    expect(rpcCalls).toEqual([]);
  });

  it("retains the fallback operation when the IndexedDB delete transaction aborts", async () => {
    const raw = JSON.stringify([
      { id: "op", name: "post_sale_offline", args: { _id: "sale" }, createdAt: 1, attempts: 0 },
    ]);
    localStorage.setItem("offline_rpc_queue_v1", raw);
    const close = vi.fn();
    vi.stubGlobal("indexedDB", {
      open: () => {
        const openRequest: Record<string, unknown> = {
          result: {
            close,
            transaction: () => {
              const tx: Record<string, unknown> = { error: new Error("transaction aborted") };
              tx["objectStore"] = () => ({
                delete: () => queueMicrotask(() => (tx["onabort"] as () => void)()),
              });
              return tx;
            },
          },
        };
        queueMicrotask(() => (openRequest["onsuccess"] as () => void)());
        return openRequest;
      },
    });
    await expect(removeRpc("op")).rejects.toThrow("transaction aborted");
    expect(localStorage.getItem("offline_rpc_queue_v1")).toBe(raw);
    expect(close).toHaveBeenCalledOnce();
  });

  it("waits for the IndexedDB delete transaction to commit before removing the fallback", async () => {
    const raw = JSON.stringify([
      { id: "op", name: "post_sale_offline", args: { _id: "sale" }, createdAt: 1, attempts: 0 },
    ]);
    localStorage.setItem("offline_rpc_queue_v1", raw);
    let commit: (() => void) | undefined;
    vi.stubGlobal("indexedDB", {
      open: () => {
        const openRequest: Record<string, unknown> = {
          result: {
            close: vi.fn(),
            transaction: () => {
              const tx: Record<string, unknown> = {};
              tx["objectStore"] = () => ({
                delete: () => {
                  const request: Record<string, unknown> = {};
                  queueMicrotask(() => (request["onsuccess"] as (() => void) | undefined)?.());
                  commit = () => (tx["oncomplete"] as () => void)();
                  return request;
                },
              });
              return tx;
            },
          },
        };
        queueMicrotask(() => (openRequest["onsuccess"] as () => void)());
        return openRequest;
      },
    });
    const removal = removeRpc("op");
    await vi.waitFor(() => expect(commit).toBeTypeOf("function"));
    expect(localStorage.getItem("offline_rpc_queue_v1")).toBe(raw);
    commit!();
    await removal;
    expect(localStorage.getItem("offline_rpc_queue_v1")).toBe("[]");
  });

  it("replays the same posting operation after a simulated committed response is lost", async () => {
    loseFirstSaleResponse = true;
    await expect(postSaleDocument("invoice-1", undefined, "user-1")).resolves.toBe("queued");
    expect(await getRpcQueue()).toHaveLength(1);
    expect((await syncQueuedRpc()).synced).toBe(1);
    expect(simulatedSaleCommits).toBe(1);
    expect(rpcCalls).toHaveLength(2);
    expect(rpcCalls[0]).toEqual(rpcCalls[1]);
    expect(await getRpcQueue()).toHaveLength(0);
  });

  it("posts a pending draft only after its queued save succeeds", async () => {
    await enqueueRpc(
      { id: "draft-op", name: "save_sale_draft_offline", args: { _id: "invoice-pending" } },
      "user-1",
    );
    await expect(postSaleDocument("invoice-pending", undefined, "user-1")).resolves.toBe("queued");
    await expect(postSaleDocument("invoice-pending", undefined, "user-1")).resolves.toBe("queued");
    const queue = await getRpcQueue();
    expect(queue).toHaveLength(2);
    expect(queue[1]).toMatchObject({ name: "post_sale_offline", after: "draft-op" });
    expect(rpcCalls).toEqual([]);
    expect((await syncQueuedRpc()).synced).toBe(2);
    expect(rpcCalls.map(({ name }) => name)).toEqual([
      "save_sale_draft_offline",
      "post_sale_offline",
    ]);
  });

  it("does not silently discard a changed operation with the same ID", async () => {
    await enqueueRpc(
      { id: "draft-op", name: "save_sale_draft_offline", args: { _id: "sale", _notes: "first" } },
      "user-1",
    );
    await enqueueRpc(
      { id: "draft-op", name: "save_sale_draft_offline", args: { _notes: "first", _id: "sale" } },
      "user-1",
    );
    await expect(
      enqueueRpc(
        {
          id: "draft-op",
          name: "save_sale_draft_offline",
          args: { _id: "sale", _notes: "changed" },
        },
        "user-1",
      ),
    ).rejects.toThrow("بيانات مختلفة");
    expect(await getRpcQueue()).toMatchObject([{ args: { _notes: "first" } }]);
  });

  it("requires review instead of treating a stopped posting as queued", async () => {
    await enqueueRpc(
      { id: "post-op", name: "post_sale_offline", args: { _id: "sale" }, status: "manual" },
      "user-1",
    );
    await expect(postSaleDocument("sale", undefined, "user-1")).rejects.toThrow(
      "مراجعة في المزامنة",
    );
    expect(rpcCalls).toEqual([]);
  });

  it("blocks editing an invoice with an older queued save or posting", async () => {
    await enqueueRpc(
      { id: "draft-op", name: "save_sale_draft_offline", args: { _id: "sale" }, status: "manual" },
      "user-1",
    );
    await enqueueRpc(
      { id: "post-op", name: "post_sale_offline", args: { _id: "sale" }, after: "draft-op" },
      "user-1",
    );
    await expect(assertSaleCanBeSaved("sale")).rejects.toThrow("راجع المزامنة");
    await expect(assertSaleCanBeSaved("another-sale")).resolves.toBeUndefined();
    await expect(postSaleDocument("sale", undefined, "user-1")).rejects.toThrow("مسودة الفاتورة");
    expect(rpcCalls).toEqual([]);
  });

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
  it("keeps electronic payments out of drawer and replays the original wallet allocation", async () => {
    allowedRpcNames.add("post_sale_with_payments");
    try {
      await queueNewSale(
        { ...sale, paymentMethod: "wallet", walletId: "wallet-1", affectsDrawer: false },
        2,
      );
      const [draft, post] = await getRpcQueue();
      expect(draft?.args).toMatchObject({ _paid_amount: 100, _affects_drawer: false });
      expect(post).toMatchObject({
        name: "post_sale_with_payments",
        after: draft?.id,
        args: { _payments: [{ amount: 100, payment_method: "wallet", wallet_id: "wallet-1" }] },
      });
      await syncQueuedRpc();
      expect(rpcCalls.map((r) => r.name)).toEqual([
        "save_sale_draft_offline",
        "post_sale_with_payments",
      ]);
    } finally {
      allowedRpcNames.delete("post_sale_with_payments");
    }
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

  it("does not save a posting retry under a different account", async () => {
    await enqueueRpc({ id: "owned-sale", name: "post_sale_offline", args: {} }, "user-1");
    sessionUserId = "user-2";
    await expect(
      enqueueRpc({ id: "new-sale", name: "post_sale_offline", args: {} }, "user-1"),
    ).rejects.toThrow("تغيّر حساب المستخدم");
    await expect(queueNewSale(sale, 1, "user-1")).rejects.toThrow("تغيّر حساب المستخدم");
    await expect(
      enqueueRpc({ id: "owned-sale", name: "post_sale_offline", args: {} }, "user-1"),
    ).rejects.toThrow("تغيّر حساب المستخدم");
    expect(await getRpcQueue()).toMatchObject([{ id: "owned-sale", ownerId: "user-1" }]);
  });

  it("prevents another account from removing or resolving a user's queued operation", async () => {
    await enqueueRpc({ id: "owned-sale", name: "post_sale_offline", args: {} }, "user-1");
    sessionUserId = "user-2";
    await expect(removeRpc("owned-sale", "user-2")).rejects.toThrow("حساب مستخدم آخر");
    await expect(markRpcManual("owned-sale", "user-2")).rejects.toThrow("حساب مستخدم آخر");
    await expect(clearRpcConflict("owned-sale", "user-2")).rejects.toThrow("حساب مستخدم آخر");
    await expect(removeRpc("owned-sale", "user-1")).rejects.toThrow("تغيّر حساب المستخدم");
    expect(await getRpcQueue()).toMatchObject([{ id: "owned-sale", ownerId: "user-1" }]);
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

  it("backs off each failing operation even when remote failure tracking is unavailable", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(100_000);
    try {
      await enqueueRpc({ id: "failing", name: "save_sale_draft_offline", args: {} });
      rejectSaleDraft = true;
      expect(await syncQueuedRpc({ automatic: true })).toMatchObject({ failedIds: ["failing"] });
      for (let attempts = 1; attempts <= 6; attempts++) {
        expect(await getRpcQueue()).toMatchObject([
          { id: "failing", attempts, lastAttemptedAt: Date.now() },
        ]);
        if (attempts === 1) {
          await enqueueRpc({ id: "ready", name: "post_sale_offline", args: {} });
          expect(await syncQueuedRpc({ automatic: true })).toMatchObject({ synced: 1 });
          expect(rpcCalls.map(({ name }) => name)).toEqual([
            "save_sale_draft_offline",
            "post_sale_offline",
          ]);
        }
        const before = rpcCalls.length;
        clock.mockReturnValue(Date.now() + 4_000 * 2 ** attempts - 1);
        expect((await syncQueuedRpc({ automatic: true })).failedIds).toEqual([]);
        expect(rpcCalls).toHaveLength(before);
        clock.mockReturnValue(Date.now() + 1);
        if (attempts < 6) {
          expect((await syncQueuedRpc({ automatic: true })).failedIds).toEqual(["failing"]);
        }
      }
      clock.mockReturnValue(Date.now() + 600_000);
      expect((await syncQueuedRpc({ automatic: true })).failedIds).toEqual([]);
      expect(rpcCalls.filter(({ name }) => name === "save_sale_draft_offline")).toHaveLength(6);
      rejectSaleDraft = false;
      expect(await syncQueuedRpc({ onlyIds: ["failing"] })).toMatchObject({
        synced: 1,
        remaining: 0,
      });
    } finally {
      clock.mockRestore();
    }
  });

  it("does not post while the prerequisite draft is cooling down", async () => {
    await queueNewSale(sale, 1, "user-1");
    rejectSaleDraft = true;
    await syncQueuedRpc({ automatic: true });
    rejectSaleDraft = false;
    await syncQueuedRpc({ automatic: true });
    expect(rpcCalls.map(({ name }) => name)).toEqual(["save_sale_draft_offline"]);
    expect(await getRpcQueue()).toHaveLength(2);
  });

  it("retries only the selected operation without bypassing conflict checks", async () => {
    serverProduct = { id: "p1", updated_at: "2026-01-03T00:00:00Z", price: 99 };
    await enqueueRpc({ id: "other", name: "post_sale_offline", args: { _id: "sale" } });
    await enqueueRpc({
      id: "edit",
      name: "save_product_offline",
      args: { _id: "p1", _product: { updated_at: "2026-01-01T00:00:00Z", price: 10 } },
    });
    expect(await syncQueuedRpc({ onlyIds: ["edit"] })).toMatchObject({ synced: 0, remaining: 2 });
    expect(rpcCalls).toEqual([]);
    expect((await getRpcQueue()).find((item) => item.id === "edit")?.conflict).toBeTruthy();
    expect(await syncQueuedRpc({ onlyIds: ["other"] })).toMatchObject({ synced: 1, remaining: 1 });
    expect(rpcCalls.map(({ name }) => name)).toEqual(["post_sale_offline"]);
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
