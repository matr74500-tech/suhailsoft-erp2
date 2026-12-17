import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useSaleWarehousePreference } from "@/hooks/use-sale-warehouse";

const remote = vi.hoisted(() => ({
  preference: { automatic: true, priority: ["second", "first"] },
  write: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        update: (row: unknown) => {
          remote.write(row);
          return query;
        },
        maybeSingle: async () => ({ data: { sale_warehouse_preference: remote.preference } }),
        single: async () => ({ data: { id: "owner" } }),
      };
      return query;
    },
  },
}));

it("pulls account priority but preserves local edits until explicitly published", async () => {
  const hook = renderHook(() => useSaleWarehousePreference("owner"));
  await waitFor(() => expect(hook.result.current.value).toEqual(remote.preference));
  const edited = { automatic: false, priority: ["first", "second"] };
  act(() => hook.result.current.save(edited));
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(hook.result.current.value).toEqual(edited);
  await hook.result.current.publish();
  expect(remote.write).toHaveBeenCalledWith({ sale_warehouse_preference: edited });
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(hook.result.current.value).toEqual(remote.preference);
  hook.unmount();
  localStorage.removeItem("sale-warehouse-preference:v1:owner");
});
