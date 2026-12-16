import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUnconfirmedSales } from "./use-unconfirmed-sales";
import { UnconfirmedSalesNotice } from "@/components/UnconfirmedSalesNotice";

function Screen({ owner }: { owner: string }) {
  const pending = useUnconfirmedSales(owner);
  return (
    <>
      <UnconfirmedSalesNotice {...pending} />
      <button onClick={() => pending.mark("invoice-42")}>mark</button>
    </>
  );
}

describe("unconfirmed sale notice", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());
  it("persists across remounts, scopes the warning to the owner, and clears after acknowledgement", () => {
    const page = render(<Screen owner="owner-a" />);
    fireEvent.click(screen.getByRole("button", { name: "mark" }));
    expect(screen.getByRole("alert")).toHaveTextContent("invoice-42");
    page.rerender(<Screen owner="owner-b" />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    page.unmount();
    render(<Screen owner="owner-a" />);
    expect(screen.getByRole("alert")).toHaveTextContent("invoice-42");
    fireEvent.click(screen.getByRole("button", { name: "تحققت من حالة الفاتورة" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("retains a session warning when browser storage rejects writes", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    render(<Screen owner="no-storage" />);
    fireEvent.click(screen.getByRole("button", { name: "mark" }));
    expect(screen.getByRole("alert")).toHaveTextContent("invoice-42");
    expect(screen.getByRole("alert")).toHaveTextContent("تعذّر حفظ التنبيه في المتصفح");
    fireEvent.click(screen.getByRole("button", { name: "تحققت من حالة الفاتورة" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("does not silently discard a corrupted saved warning", () => {
    localStorage.setItem("sales-unconfirmed:v1:owner-a", "{broken");
    render(<Screen owner="owner-a" />);
    expect(screen.getByRole("alert")).toHaveTextContent("تعذّر قراءة معرّف الفاتورة");
    fireEvent.click(screen.getByRole("button", { name: "تحققت من حالة الفاتورة" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
