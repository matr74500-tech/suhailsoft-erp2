import { fireEvent, render, screen, act } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  buildLineUnitOptions,
  cycleLineUnit,
  resolveLineUnitFactor,
  resolvePriceForUnit,
} from "@/lib/sale-unit-switch";
import { useLineUnitShortcut } from "@/hooks/use-line-unit-shortcut";
import type { Product } from "@/hooks/use-inventory";

const mockProduct = {
  id: "p1",
  name: "سكر 1كجم",
  unit: "حبة",
  price: 1000,
  pack_capacity: 24,
} as unknown as Product;

describe("sale-unit-switch helpers", () => {
  it("builds standard unit options including dozen, half dozen, pack, carton, and extra DB units", () => {
    const options = buildLineUnitOptions(mockProduct, [{ name: "باكت", factor: 8 }]);
    const names = options.map((o) => o.name);
    expect(names).toContain("حبة");
    expect(names).toContain("نص شدة");
    expect(names).toContain("نص درزن");
    expect(names).toContain("شدة");
    expect(names).toContain("درزن");
    expect(names).toContain("كرتون");
    expect(names).toContain("باكت");
    expect(resolveLineUnitFactor(mockProduct, "باكت", [{ name: "باكت", factor: 8 }])).toBe(8);
  });

  it("cycles units forward and backward cleanly", () => {
    const next = cycleLineUnit(mockProduct, "حبة", [], "next");
    expect(next.unitName).toBe("نص شدة");
    expect(next.factor).toBe(5);
    const prev = cycleLineUnit(mockProduct, "نص شدة", [], "prev");
    expect(prev.unitName).toBe("حبة");
    expect(prev.factor).toBe(1);
  });

  it("scales unit price when switching to dozen or custom pack", () => {
    const dozen = resolvePriceForUnit(mockProduct, "price", "درزن");
    expect(dozen.factor).toBe(12);
    expect(dozen.price).toBe(12000);

    const customPack = resolvePriceForUnit(mockProduct, "price", "باكت", [
      { name: "باكت", factor: 8 },
    ]);
    expect(customPack.factor).toBe(8);
    expect(customPack.price).toBe(8000);
  });
});

function ShortcutHarness({
  lineCount = 4,
  initialSelected = -1,
  onCycle,
}: {
  lineCount?: number;
  initialSelected?: number;
  onCycle: (index: number, dir: "next" | "prev") => void;
}) {
  const [selected, setSelected] = useState(initialSelected);
  const { awaitingDigit } = useLineUnitShortcut({
    enabled: true,
    lineCount,
    selectedIndex: selected,
    onCycleLine: onCycle,
    chordWindowMs: 1000,
    singleTapDelayMs: 120,
  });
  return (
    <div>
      <button type="button" onClick={() => setSelected(1)}>
        select-row-2
      </button>
      <span data-testid="armed">{awaitingDigit ? "yes" : "no"}</span>
    </div>
  );
}

describe("useLineUnitShortcut", () => {
  it("cycles row #3 when pressing F7 then 3", () => {
    const onCycle = vi.fn();
    render(<ShortcutHarness lineCount={4} onCycle={onCycle} />);

    fireEvent.keyDown(document.body, { key: "F7" });
    expect(screen.getByTestId("armed").textContent).toBe("yes");
    fireEvent.keyDown(document.body, { key: "3" });

    expect(onCycle).toHaveBeenCalledExactlyOnceWith(2, "next");
    expect(screen.getByTestId("armed").textContent).toBe("no");
  });

  it("cycles the mouse-selected row when pressing F7 alone after short delay", () => {
    vi.useFakeTimers();
    try {
      const onCycle = vi.fn();
      render(<ShortcutHarness lineCount={4} initialSelected={1} onCycle={onCycle} />);

      fireEvent.keyDown(document.body, { key: "F7" });
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(onCycle).toHaveBeenCalledExactlyOnceWith(1, "next");
    } finally {
      vi.useRealTimers();
    }
  });

  it("supports F7 + digit override even when another row is selected", () => {
    vi.useFakeTimers();
    try {
      const onCycle = vi.fn();
      render(<ShortcutHarness lineCount={4} initialSelected={0} onCycle={onCycle} />);

      fireEvent.keyDown(document.body, { key: "F7" });
      fireEvent.keyDown(document.body, { key: "3" });
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(onCycle).toHaveBeenCalledExactlyOnceWith(2, "next");
    } finally {
      vi.useRealTimers();
    }
  });
});
