import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Product } from "@/hooks/use-inventory";
import { UnifiedSearchInput } from "@/components/UnifiedSearchInput";
import { resolveUnifiedProductQuery } from "@/lib/unified-search";

const scannerState = vi.hoisted(() => ({
  detectedCode: "99001",
}));

vi.mock("@/components/BarcodeScanner", () => ({
  BarcodeScanner: ({ onDetected }: { onDetected: (code: string) => void | boolean }) => (
    <button
      type="button"
      aria-label="مسح الباركود"
      onClick={() => onDetected(scannerState.detectedCode)}
    >
      مسح بالكاميرا
    </button>
  ),
}));

const sampleProducts = [
  {
    id: "p1",
    name: "علبة حليب",
    code: "A1",
    barcode: "111",
    custom_barcode: "99001",
    price: 100,
    unit: "حبة",
  },
  {
    id: "p2",
    name: "حليب كبير",
    code: "A2",
    barcode: "222",
    custom_barcode: null,
    price: 200,
    unit: "حبة",
  },
] as Product[];

function ControlledUnifiedSearch(props: {
  onSelectProduct: (p: Product) => boolean | void;
  onScanDetected?: (code: string) => boolean | void;
  onEnterOrSelect?: (product?: Product, query?: string) => boolean | void;
  showSuggestions?: boolean;
}) {
  const [value, setValue] = useState("");
  return (
    <UnifiedSearchInput
      value={value}
      onChange={setValue}
      products={sampleProducts}
      onSelectProduct={props.onSelectProduct}
      {...(props.onScanDetected ? { onScanDetected: props.onScanDetected } : {})}
      {...(props.onEnterOrSelect ? { onEnterOrSelect: props.onEnterOrSelect } : {})}
      {...(props.showSuggestions !== undefined ? { showSuggestions: props.showSuggestions } : {})}
    />
  );
}

describe("resolveUnifiedProductQuery", () => {
  it("prioritizes exact barcode/custom_barcode/code over partial text", () => {
    expect(resolveUnifiedProductQuery(sampleProducts, "99001")).toMatchObject({
      kind: "code",
      product: sampleProducts[0],
    });
    expect(resolveUnifiedProductQuery(sampleProducts, "A2")).toMatchObject({
      kind: "code",
      product: sampleProducts[1],
    });
  });

  it("normalizes Arabic spelling and distinguishes single vs multiple matches", () => {
    expect(resolveUnifiedProductQuery(sampleProducts, "علبه")).toMatchObject({
      kind: "single",
      product: sampleProducts[0],
    });
    expect(resolveUnifiedProductQuery(sampleProducts, "حليب")).toMatchObject({
      kind: "multiple",
    });
    expect(resolveUnifiedProductQuery(sampleProducts, "غير موجود")).toMatchObject({
      kind: "none",
    });
  });
});

describe("UnifiedSearchInput", () => {
  it("renders a single search input and a single camera scanner button", () => {
    render(<ControlledUnifiedSearch onSelectProduct={vi.fn()} />);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "مسح الباركود" })).toHaveLength(1);
  });

  it("routes Arabic text Enter, exact barcode Enter, and camera scans through the same engine", () => {
    const onSelectProduct = vi.fn().mockReturnValue(true);
    const onScanDetected = vi.fn().mockReturnValue(true);
    const onEnterOrSelect = vi.fn();

    render(
      <ControlledUnifiedSearch
        onSelectProduct={onSelectProduct}
        onScanDetected={onScanDetected}
        onEnterOrSelect={onEnterOrSelect}
      />,
    );

    const input = screen.getByRole("textbox") as HTMLInputElement;

    // 1. Arabic normalized single text match via Enter
    fireEvent.change(input, { target: { value: "علبه" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectProduct).toHaveBeenCalledWith(sampleProducts[0], { source: "enter" });
    expect(input.value).toBe("");

    // 2. Ambiguous multi-match keeps query and notifies handler
    fireEvent.change(input, { target: { value: "حليب" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onEnterOrSelect).toHaveBeenCalledWith(undefined, "حليب");
    expect(input.value).toBe("حليب");

    // 3. Exact custom barcode via Enter routes to onScanDetected and clears input
    fireEvent.change(input, { target: { value: "99001" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onScanDetected).toHaveBeenCalledWith("99001");
    expect(input.value).toBe("");

    // 4. Camera scanner routes to the exact same onScanDetected handler
    scannerState.detectedCode = "222";
    fireEvent.click(screen.getByRole("button", { name: "مسح الباركود" }));
    expect(onScanDetected).toHaveBeenCalledWith("222");
  });

  it("retains the typed text when onSelectProduct rejects a non-exact single match", () => {
    const onSelectProduct = vi.fn().mockReturnValue(false);
    render(<ControlledUnifiedSearch onSelectProduct={onSelectProduct} />);

    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "علبه" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSelectProduct).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("علبه");
  });
});
