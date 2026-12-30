import { fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { useAutoFocusSearch } from "@/hooks/use-auto-focus-search";

function Harness({
  showDialog = false,
  ignoredKeys,
  onF8Scan,
}: {
  showDialog?: boolean;
  ignoredKeys?: readonly string[];
  onF8Scan?: (code: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");

  useAutoFocusSearch({
    inputRef,
    value,
    onChange: setValue,
    ...(ignoredKeys !== undefined ? { ignoredKeys } : {}),
    ...(onF8Scan !== undefined ? { onF8Scan } : {}),
  });

  return (
    <div>
      <input
        ref={inputRef}
        aria-label="بحث الصنف"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="button">زر عادي</button>
      {showDialog && (
        <div role="dialog" aria-modal="true">
          نافذة مفتوحة
        </div>
      )}
    </div>
  );
}

describe("useAutoFocusSearch", () => {
  it("focuses the search box and appends typed characters from unfocused state", () => {
    render(<Harness />);
    const input = screen.getByLabelText("بحث الصنف") as HTMLInputElement;
    expect(input).not.toHaveFocus();

    fireEvent.keyDown(document.body, { key: "د" });
    fireEvent.keyDown(document.body, { key: "و" });
    fireEvent.keyDown(document.body, { key: "ا" });

    expect(input.value).toBe("دوا");
    expect(input).toHaveFocus();
  });

  it("ignores explicitly excluded keys such as POS quantity multiplier *", () => {
    render(<Harness ignoredKeys={["*"]} />);
    const input = screen.getByLabelText("بحث الصنف") as HTMLInputElement;

    fireEvent.keyDown(document.body, { key: "*" });
    expect(input.value).toBe("");
    expect(input).not.toHaveFocus();
  });

  it("does not steal typing while a modal dialog is open", () => {
    render(<Harness showDialog />);
    const input = screen.getByLabelText("بحث الصنف") as HTMLInputElement;

    fireEvent.keyDown(document.body, { key: "a" });
    expect(input.value).toBe("");
    expect(input).not.toHaveFocus();
  });

  it("forwards unfocused F8 barcode bursts to onF8Scan", () => {
    const onF8Scan = vi.fn();
    render(<Harness onF8Scan={onF8Scan} />);

    fireEvent.keyDown(document.body, { key: "F8" });
    for (const ch of "628990011") {
      fireEvent.keyDown(document.body, { key: ch });
    }
    fireEvent.keyDown(document.body, { key: "Enter" });

    expect(onF8Scan).toHaveBeenCalledExactlyOnceWith("628990011");
  });
});
