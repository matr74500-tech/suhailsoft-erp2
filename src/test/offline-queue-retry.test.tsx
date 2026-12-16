import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const fixture = vi.hoisted(() => ({
  sync: vi.fn(),
  queue: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));
vi.mock("@/lib/use-auth", () => ({ useAuth: () => ({ session: { user: { id: "owner" } } }) }));
vi.mock("@/lib/offline/rpc-queue", () => ({
  getRpcQueue: fixture.queue,
  removeRpc: vi.fn(),
  rpcBackoffDelayMs: () => 4000,
  rpcShouldAutoRetry: () => true,
}));
vi.mock("@/lib/offline/rpc-sync", () => ({ syncQueuedRpc: fixture.sync }));
vi.mock("sonner", () => ({
  toast: { success: fixture.success, error: fixture.error, info: fixture.info },
}));
import { OfflineQueue } from "@/components/OfflineQueue";

const item = {
  id: "op",
  ownerId: "owner",
  name: "save_product_offline",
  args: {},
  createdAt: 1,
  attempts: 1,
};

describe("retry a queued operation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fixture.queue.mockResolvedValue([item]);
    fixture.sync.mockResolvedValue({ synced: 1, remaining: 0, errors: [], failedIds: [] });
  });

  it("runs only the selected operation and reports confirmed success", async () => {
    render(<OfflineQueue />);
    fireEvent.click(await screen.findByTitle("إعادة المحاولة"));
    await waitFor(() => expect(fixture.sync).toHaveBeenCalledWith({ onlyIds: ["op"] }));
    expect(fixture.success).toHaveBeenCalledWith("تمت مزامنة العملية");
  });

  it("does not bypass a saved conflict", async () => {
    fixture.queue.mockResolvedValue([
      { ...item, conflict: { local: {}, server: {}, serverUpdatedAt: null } },
    ]);
    render(<OfflineQueue />);
    fireEvent.click(await screen.findByTitle("إعادة المحاولة"));
    expect(fixture.sync).not.toHaveBeenCalled();
    expect(fixture.error).toHaveBeenCalledWith("راجع تعارض العملية قبل إعادة مزامنتها");
  });

  it("does not report success when an earlier dependency still blocks the operation", async () => {
    fixture.sync.mockResolvedValue({ synced: 0, remaining: 1, errors: [], failedIds: [] });
    render(<OfflineQueue />);
    fireEvent.click(await screen.findByTitle("إعادة المحاولة"));
    await waitFor(() => expect(fixture.info).toHaveBeenCalled());
    expect(fixture.success).not.toHaveBeenCalled();
  });
});
