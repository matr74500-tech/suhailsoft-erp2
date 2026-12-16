import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ rpc: vi.fn(), queue: vi.fn(), session: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: fixture.rpc, auth: { getSession: fixture.session } },
}));
vi.mock("@/lib/offline/rpc-queue", async (original) => ({
  ...(await original<typeof import("@/lib/offline/rpc-queue")>()),
  enqueueRpc: fixture.queue,
}));
import { postSaleDocument, SalePostingOutcomeUnknownError } from "./sales-documents";

describe("sale posting recovery", () => {
  beforeEach(() => {
    fixture.rpc.mockReset().mockResolvedValue({ error: null, status: 200 });
    fixture.queue.mockReset().mockResolvedValue(undefined);
    fixture.session.mockReset().mockResolvedValue({ data: { session: { user: { id: "owner" } } } });
  });
  afterEach(() => vi.restoreAllMocks());

  it("returns posted when the server confirms the sale", async () => {
    await expect(postSaleDocument("sale-1", undefined, "owner")).resolves.toBe("posted");
    expect(fixture.queue).not.toHaveBeenCalled();
  });
  it("does not send a sale after the account changes", async () => {
    fixture.session.mockResolvedValue({ data: { session: { user: { id: "another-owner" } } } });
    await expect(postSaleDocument("sale-1", undefined, "owner")).rejects.toThrow(
      "تغيّر حساب المستخدم",
    );
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
  it("queues the same operation ID when the response is lost", async () => {
    fixture.rpc.mockResolvedValue({ error: { message: "TypeError: Failed to fetch" }, status: 0 });
    await expect(postSaleDocument("sale-1", undefined, "owner")).resolves.toBe("queued");
    const [name, args] = fixture.rpc.mock.calls[0]!;
    expect(name).toBe("post_sale_offline");
    expect(fixture.queue).toHaveBeenCalledWith({ id: args._operation_id, name, args }, "owner");
  });
  it("retains split payment allocations when a gateway response fails", async () => {
    fixture.rpc.mockResolvedValue({ error: { message: "Bad Gateway" }, status: 502 });
    const payments = [
      { payment_method: "card", amount: 40 },
      { payment_method: "cash", amount: 60 },
    ];
    await expect(postSaleDocument("sale-2", payments, "owner")).resolves.toBe("queued");
    const [name, args] = fixture.rpc.mock.calls[0]!;
    expect(name).toBe("post_sale_with_payments");
    expect(args._payments).toEqual(payments);
    expect(fixture.queue).toHaveBeenCalledWith({ id: args._operation_id, name, args }, "owner");
  });
  it("does not queue a definite business rejection", async () => {
    fixture.rpc.mockResolvedValue({ error: { message: "الرصيد غير كافٍ" }, status: 400 });
    await expect(postSaleDocument("sale-3", undefined, "owner")).rejects.toThrow("الرصيد غير كافٍ");
    expect(fixture.queue).not.toHaveBeenCalled();
  });
  it("reports an unknown result and invoice ID if the response and queue write both fail", async () => {
    fixture.rpc.mockRejectedValue(new TypeError("network failure"));
    fixture.queue.mockRejectedValue(new Error("queue unavailable"));
    const error = await postSaleDocument("sale-4", undefined, "owner").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SalePostingOutcomeUnknownError);
    expect(error).toHaveProperty("invoiceId", "sale-4");
    expect((error as Error).message).toContain("تحقق من حالتها");
  });
  it("distinguishes a failed offline queue write from a sent request", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    fixture.queue.mockRejectedValue(new Error("queue unavailable"));
    const error = await postSaleDocument("sale-5", undefined, "owner").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SalePostingOutcomeUnknownError);
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
});
