import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

const state = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  reload: vi.fn(async () => {}),
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  patchCalls: [] as unknown[],
  warehouses: [
    {
      id: "wh-1",
      name: "المحل الرئيسي",
      branch_id: "00000000-0000-0000-0000-000000000001",
      created_at: "2027-01-01T00:00:00Z",
    },
  ],
}));

vi.mock("sonner", () => ({
  toast: {
    success: state.success,
    error: state.error,
    info: state.info,
  },
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: { component: unknown }) => ({
    component: opts.component,
    options: opts,
  }),
  Outlet: () => null,
  useLocation: () => "/settings",
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/SettingsNav", () => ({
  SettingsNav: () => <nav data-testid="settings-nav" />,
}));

vi.mock("@/components/ConfirmDialog", () => ({
  useConfirmDialog: () => ({
    confirmAction: vi.fn(async () => true),
    confirmDialog: null,
  }),
}));

vi.mock("@/components/settings/OptionalFeaturesPanel", () => ({
  OptionalFeaturesPanel: () => null,
}));
vi.mock("@/components/settings/CatalogSettingsPanel", () => ({
  CatalogSettingsPanel: () => null,
}));
vi.mock("@/components/settings/AdvancedOpsSettingsPanel", () => ({
  AdvancedOpsSettingsPanel: () => null,
}));

vi.mock("@/lib/offline/inventory-cache", () => ({
  patchCachedInventoryRow: vi.fn(async (...args: unknown[]) => {
    state.patchCalls.push(args);
  }),
}));

vi.mock("@/hooks/use-inventory", () => ({
  useInventory: () => ({
    products: [],
    warehouses: state.warehouses,
    stock: [],
    reorders: [],
    categories: [],
    units: [],
    fields: [],
    settings: null,
    minimums: [],
    shelfStock: [],
    currencies: [],
    exchangeRates: [],
    loading: false,
    cacheError: null,
    reload: state.reload,
    qty: () => 0,
  }),
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1" } },
    can: () => true,
    canAction: () => true,
    canPage: () => true,
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { user: { id: "user-1" } } } })),
    },
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      return { data: null, error: null };
    }),
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: [], error: null }),
        }),
      }),
      delete: () => ({
        eq: async () => ({ error: null }),
      }),
    })),
  },
}));

import { Route } from "@/routes/settings";
import { setCurrentBranchId, DEFAULT_BRANCH_ID } from "@/lib/branches";

describe("Settings warehouses branch scoping and refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.rpcCalls = [];
    state.patchCalls = [];
    setCurrentBranchId(DEFAULT_BRANCH_ID);
  });

  it("saves new warehouses with active branch_id and refreshes inventory immediately", async () => {
    const branchId = "11111111-1111-4111-8111-111111111111";
    setCurrentBranchId(branchId);

    const Page = Route.options.component as () => ReactElement;
    render(<Page />);

    const warehousesTab = screen.getByRole("tab", { name: "المستودعات" });
    fireEvent.mouseDown(warehousesTab);
    fireEvent.click(warehousesTab);

    await waitFor(() => {
      expect(screen.getByText("المحل الرئيسي")).toBeInTheDocument();
    });

    const input = document.querySelector<HTMLInputElement>('form input[type="text"]');
    expect(input).not.toBeNull();
    fireEvent.change(input!, { target: { value: "مخزن الصيدلية" } });

    const submitButton = screen.getByRole("button", { name: /إضافة/ });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(state.rpcCalls).toHaveLength(1);
    });

    expect(state.rpcCalls[0]).toMatchObject({
      fn: "save_catalog_setting_offline",
      args: {
        _table: "warehouses",
        _record: {
          name: "مخزن الصيدلية",
          branch_id: branchId,
        },
      },
    });
    await waitFor(() => {
      expect(state.reload).toHaveBeenCalledTimes(1);
      expect(screen.getByText("مخزن الصيدلية")).toBeInTheDocument();
    });
  });
});
