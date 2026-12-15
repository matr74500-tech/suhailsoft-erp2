import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";

const scanner = vi.hoisted(() => ({ decode: undefined as undefined | ((code: string) => void) }));
vi.mock("html5-qrcode", () => ({
  Html5Qrcode: class {
    isScanning = true;
    start(_camera: unknown, _config: unknown, decode: (code: string) => void) {
      scanner.decode = decode;
      return Promise.resolve();
    }
    stop() {
      return Promise.resolve();
    }
    clear() {}
  },
}));
import { BarcodeScanner } from "@/components/BarcodeScanner";

function Screen({ accepted }: { accepted: boolean }) {
  const amount = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={amount} aria-label="المبلغ" />
      <BarcodeScanner onDetected={() => accepted} focusAfterScan={() => amount.current?.focus()} />
    </>
  );
}

describe("camera scan focus", () => {
  it("focuses the amount after the camera dialog closes following a successful scan", async () => {
    scanner.decode = undefined;
    render(<Screen accepted />);
    fireEvent.click(screen.getByRole("button", { name: "مسح الباركود" }));
    await waitFor(() => expect(scanner.decode).toBeDefined());
    act(() => scanner.decode!("123"));
    await waitFor(() => expect(screen.getByLabelText("المبلغ")).toHaveFocus());
  });
  it("does not force the amount focus after an unsuccessful scan", async () => {
    scanner.decode = undefined;
    render(<Screen accepted={false} />);
    fireEvent.click(screen.getByRole("button", { name: "مسح الباركود" }));
    await waitFor(() => expect(scanner.decode).toBeDefined());
    act(() => scanner.decode!("123"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("المبلغ")).not.toHaveFocus();
  });
});
