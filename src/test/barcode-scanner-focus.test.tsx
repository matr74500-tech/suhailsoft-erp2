import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";

const scanner = vi.hoisted(() => ({
  decode: undefined as undefined | ((code: string) => void),
  lastFacing: undefined as undefined | string,
  failOnce: false,
  torchSupported: false,
  torchApplied: [] as boolean[],
}));
vi.mock("html5-qrcode", () => ({
  Html5Qrcode: class {
    isScanning = true;
    start(camera: { facingMode: string }, _config: unknown, decode: (code: string) => void) {
      scanner.lastFacing = camera.facingMode;
      if (scanner.failOnce) {
        scanner.failOnce = false;
        return Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
      }
      scanner.decode = decode;
      return Promise.resolve();
    }
    stop() {
      return Promise.resolve();
    }
    clear() {}
    getRunningTrackCameraCapabilities() {
      return {
        torchFeature: () => ({
          isSupported: () => scanner.torchSupported,
          apply: async (value: boolean) => {
            scanner.torchApplied.push(value);
          },
        }),
      };
    }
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
    scanner.failOnce = false;
    scanner.torchSupported = false;
    render(<Screen accepted />);
    fireEvent.click(screen.getByRole("button", { name: "مسح الباركود" }));
    await waitFor(() => expect(scanner.decode).toBeDefined());
    act(() => scanner.decode!("123"));
    await waitFor(() => expect(screen.getByLabelText("المبلغ")).toHaveFocus());
  });
  it("does not force the amount focus after an unsuccessful scan", async () => {
    scanner.decode = undefined;
    scanner.failOnce = false;
    scanner.torchSupported = false;
    render(<Screen accepted={false} />);
    fireEvent.click(screen.getByRole("button", { name: "مسح الباركود" }));
    await waitFor(() => expect(scanner.decode).toBeDefined());
    act(() => scanner.decode!("123"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("المبلغ")).not.toHaveFocus();
  });
  it("switches cameras, toggles supported torch, and retries after permission failure", async () => {
    scanner.decode = undefined;
    scanner.failOnce = true;
    scanner.torchSupported = true;
    scanner.torchApplied = [];
    render(<Screen accepted />);
    fireEvent.click(screen.getByRole("button", { name: "مسح الباركود" }));
    await screen.findByText(/تم رفض إذن الكاميرا/);
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    await waitFor(() => expect(scanner.decode).toBeDefined());
    expect(scanner.lastFacing).toBe("environment");

    const torchBtn = await screen.findByRole("button", { name: "تشغيل الإضاءة" });
    fireEvent.click(torchBtn);
    await waitFor(() => expect(scanner.torchApplied).toEqual([true]));

    fireEvent.click(screen.getByRole("button", { name: "الكاميرا الأمامية" }));
    await waitFor(() => expect(scanner.lastFacing).toBe("user"));
  });
});
