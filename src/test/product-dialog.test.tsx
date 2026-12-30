import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

function chainResult(data: unknown[] = []) {
  const result = Promise.resolve({ data, error: null });
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    order: () => chain,
    then: result.then.bind(result),
  };
  return chain;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => chainResult([]),
    rpc: vi.fn(),
  },
}));

vi.mock("@/lib/use-auth", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1" } },
    canField: () => true,
    canAction: () => true,
  }),
}));

vi.mock("@/components/BarcodeScanner", () => ({
  BarcodeScanner: ({ onDetected }: { onDetected: (code: string) => void }) => (
    <button type="button" onClick={() => onDetected("628100123456")}>
      مسح بالكاميرا
    </button>
  ),
}));

vi.mock("sonner", () => ({
  toast: {
    info: state.info,
    success: state.success,
    error: state.error,
  },
}));

import { ProductDialog } from "@/components/ProductDialog";

function renderProductDialog() {
  return render(
    <ProductDialog
      open
      onOpenChange={vi.fn()}
      categories={[]}
      warehouses={[]}
      units={[]}
      fields={[]}
    />,
  );
}

function sendF8Scan(code: string) {
  fireEvent.keyDown(document.body, { key: "F8" });
  for (const ch of code) {
    fireEvent.keyDown(document.body, { key: ch });
  }
  fireEvent.keyDown(document.body, { key: "Enter" });
}

describe("ProductDialog enhancements", () => {
  beforeEach(() => {
    state.info.mockReset();
    state.success.mockReset();
    state.error.mockReset();
  });

  it("captures barcode scans into manufacturer barcode and prevents accidental double scans", () => {
    renderProductDialog();
    const barcodeInput = screen.getByLabelText("الباركود الأساسي (المصنع)") as HTMLInputElement;

    sendF8Scan("628100123456");
    expect(barcodeInput.value).toBe("628100123456");

    // Second scan of identical code keeps it once and notifies the user.
    sendF8Scan("628100123456");
    expect(barcodeInput.value).toBe("628100123456");
    expect(state.info).toHaveBeenCalledWith(expect.stringContaining("مرة واحدة"));

    // Keyboard wedge scan landing directly inside input as concatenated duplicate collapses too.
    fireEvent.change(barcodeInput, { target: { value: "628100123456628100123456" } });
    expect(barcodeInput.value).toBe("628100123456");
  });

  it("provides device contact picker for inline supplier creation inside ProductDialog", async () => {
    const selectMock = vi
      .fn()
      .mockResolvedValue([{ name: ["مورد النور"], tel: ["+967 777-112-233"] }]);
    Object.defineProperty(navigator, "contacts", {
      configurable: true,
      value: { select: selectMock },
    });
    if (!("ContactsManager" in window)) {
      Object.defineProperty(window, "ContactsManager", {
        configurable: true,
        value: class {},
      });
    }

    try {
      renderProductDialog();
      fireEvent.click(screen.getByRole("button", { name: /مورد جديد/ }));

      const contactsBtn = screen.getByRole("button", { name: /إدخال الرقم من جهات اتصال الجهاز/ });
      fireEvent.click(contactsBtn);

      await waitFor(() => expect(selectMock).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByDisplayValue("+967777112233")).toBeInTheDocument());
      expect(screen.getByDisplayValue("مورد النور")).toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(navigator, "contacts");
    }
  });
});
