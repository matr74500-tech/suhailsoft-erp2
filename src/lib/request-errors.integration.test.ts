import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  error: vi.fn(),
  branchResult: vi.fn(),
  scopedResult: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: mocks.error } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: () => mocks.branchResult(),
      }),
    }),
  },
}));
vi.mock("@/lib/branch-scope", () => ({ branchScoped: () => mocks.scopedResult() }));

import { fetchBranches } from "./branches";
import { getOverdueCustomers } from "./assistant";

beforeEach(() => {
  vi.clearAllMocks();
});

it("suppresses the absent optional table only in the shared shell", async () => {
  mocks.branchResult.mockResolvedValue({
    data: null,
    error: {
      code: "PGRST205",
      message: "Could not find the table 'public.branches' in the schema cache",
    },
  });
  expect(await fetchBranches({ quietIfUnavailable: true })).toEqual([]);
  expect(mocks.error).not.toHaveBeenCalled();
  await fetchBranches();
  expect(mocks.error).toHaveBeenCalledWith(
    "تعذر جلب الفروع: Could not find the table 'public.branches' in the schema cache",
  );
});

it("shows the real failure when branches or overdue customers cannot be loaded", async () => {
  mocks.branchResult.mockResolvedValue({
    data: null,
    error: { code: "42501", message: "permission denied" },
  });
  await fetchBranches({ quietIfUnavailable: true });
  expect(mocks.error).toHaveBeenCalledWith("تعذر جلب الفروع: permission denied");

  mocks.scopedResult.mockResolvedValue({
    data: null,
    error: { message: "connection unavailable" },
  });
  await getOverdueCustomers();
  expect(mocks.error).toHaveBeenCalledWith("تعذر جلب العملاء المتأخرين: connection unavailable");
});
