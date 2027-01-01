import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (typeof Element !== "undefined" && !Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
}

const state = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  row: {
    id: "82f4ac05-bd9a-4762-bad2-1354ac550acf",
    singleton: true,
    shop_name: "متجر النور",
    phone: "",
    product_name_field: "name",
    price_source: "category",
    price_category: null as string | null,
    custom_price: null as number | null,
    title: "",
    show_logo: true,
    show_barcode_image: true,
    show_qr_code: false,
    label_width_mm: 50,
    label_height_mm: 30,
    labels_per_page: 10,
    printer_type: null as string | null,
    created_at: "2026-11-23T20:50:16.935Z",
    updated_at: "2026-11-23T20:50:16.935Z",
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: state.success,
    error: state.error,
  },
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: { component: unknown }) => ({
    component: opts.component,
    options: opts,
  }),
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/SettingsNav", () => ({
  SettingsNav: () => <nav data-testid="settings-nav" />,
}));

vi.mock("@/components/BarcodeSvg", () => ({
  BarcodeSvg: ({ value }: { value: string }) => (
    <svg data-testid="barcode-svg" data-value={value} />
  ),
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1" } },
    can: () => true,
    canAction: () => true,
    canPage: () => true,
    canField: () => true,
  }),
}));

vi.mock("@/lib/offline/page-cache", () => ({
  isBrowserOffline: () => false,
  isOfflineNetworkError: () => false,
  offlineActionMessage: (label: string) => label,
  readOfflineSnapshot: async () => null,
  writeOfflineSnapshot: async () => undefined,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        limit: () => ({
          maybeSingle: async () => ({ data: state.row, error: null }),
          then: (
            onFulfilled?: ((val: { data: (typeof state.row)[]; error: null }) => unknown) | null,
          ) => Promise.resolve({ data: [state.row], error: null }).then(onFulfilled),
        }),
      }),
    }),
    channel: () => {
      const ch = {
        on: () => ch,
        subscribe: () => ch,
      };
      return ch;
    },
    removeChannel: async () => "ok",
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      return { data: null, error: null };
    }),
  },
}));

import { Route as BarcodeLabelsRoute } from "@/routes/barcode_labels";
import { BarcodeLabelModal } from "@/components/BarcodeLabelModal";

describe("Barcode label settings and modal", () => {
  beforeEach(() => {
    state.rpcCalls = [];
    state.success.mockClear();
    state.error.mockClear();
    state.row = {
      ...state.row,
      shop_name: "متجر النور",
      phone: "",
      price_source: "category",
      price_category: null,
      custom_price: null,
      printer_type: null,
    };
  });

  it("saves price_source='none' without empty-string error and persists optional phone", async () => {
    const Page = BarcodeLabelsRoute.options.component as React.ComponentType;
    render(<Page />);

    const phoneInput = await screen.findByLabelText("رقم الهاتف (اختياري)");
    fireEvent.change(phoneInput, { target: { value: "777123456" } });

    const priceSourceTrigger = screen.getByLabelText("مصدر السعر");
    fireEvent.click(priceSourceTrigger);
    const noneOption = await screen.findByRole("option", { name: "بدون سعر" });
    fireEvent.click(noneOption);

    const preview = screen.getByTestId("barcode-label-settings-preview");
    expect(preview).toHaveTextContent("777123456");
    expect(preview).not.toHaveTextContent("1,500");

    fireEvent.click(screen.getByRole("button", { name: /حفظ الإعدادات/ }));

    await waitFor(() => {
      expect(state.rpcCalls).toHaveLength(1);
    });

    expect(state.rpcCalls[0]).toEqual({
      fn: "save_barcode_label_settings",
      args: expect.objectContaining({
        _shop_name: "متجر النور",
        _phone: "777123456",
        _price_source: "none",
        _price_category: null,
        _custom_price: null,
        _printer_type: null,
      }),
    });
    expect(state.success).toHaveBeenCalledWith("تم حفظ إعدادات ملصقات الباركود");
    expect(state.error).not.toHaveBeenCalled();
  });

  it("loads phone and no-price defaults in BarcodeLabelModal preview", async () => {
    state.row = {
      ...state.row,
      shop_name: "متجر الأمل",
      phone: "770001122",
      price_source: "none",
    };

    render(
      <BarcodeLabelModal
        open={true}
        onOpenChange={() => undefined}
        items={[{ id: "1", name: "كابل USB", barcode: "6281000000014", price: 500, qty: 1 }]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("770001122")).toBeInTheDocument();
    });

    expect(screen.getByDisplayValue("متجر الأمل")).toBeInTheDocument();
    expect(screen.getAllByText("770001122").length).toBeGreaterThan(0);
    expect(screen.queryByText("500")).not.toBeInTheDocument();
  });
});
