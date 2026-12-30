import { describe, expect, it } from "vitest";
import {
  hasOpenOverlayDialog,
  isCapturableSearchKey,
  isEditableElement,
} from "@/lib/keyboard-capture";

describe("keyboard capture helpers", () => {
  it("recognizes editable elements vs non-editable triggers", () => {
    const textInput = document.createElement("input");
    textInput.type = "text";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const button = document.createElement("button");

    expect(isEditableElement(textInput)).toBe(true);
    expect(isEditableElement(textarea)).toBe(true);
    expect(isEditableElement(select)).toBe(true);
    expect(isEditableElement(fileInput)).toBe(false);
    expect(isEditableElement(button)).toBe(false);
    expect(isEditableElement(document.body)).toBe(false);
  });

  it("accepts printable search characters and ignores shortcuts/modifiers", () => {
    expect(
      isCapturableSearchKey({
        key: "6",
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(true);
    expect(
      isCapturableSearchKey({
        key: "أ",
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(true);

    expect(
      isCapturableSearchKey({
        key: "?",
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(false);
    expect(
      isCapturableSearchKey({
        key: " ",
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(false);
    expect(
      isCapturableSearchKey({
        key: "F6",
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(false);
    expect(
      isCapturableSearchKey({
        key: "k",
        ctrlKey: true,
        altKey: false,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(false);
    expect(
      isCapturableSearchKey(
        {
          key: "*",
          ctrlKey: false,
          altKey: false,
          metaKey: false,
          isComposing: false,
        },
        ["*"],
      ),
    ).toBe(false);
  });

  it("detects open dialog overlays", () => {
    expect(hasOpenOverlayDialog(document)).toBe(false);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    expect(hasOpenOverlayDialog(document)).toBe(true);
    dialog.remove();
    expect(hasOpenOverlayDialog(document)).toBe(false);
  });
});
