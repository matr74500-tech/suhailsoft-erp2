/**
 * Pure predicates and helpers for safely auto-capturing global typing and
 * barcode scanner input into search boxes without interfering with inputs,
 * open modals, or application keyboard shortcuts.
 */

const DEFAULT_IGNORED_KEYS = new Set(["?", " ", "Dead", "Unidentified"]);

export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    type?: string;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = el.tagName?.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const inputType = el.type?.toLowerCase();
    // File, checkbox, radio, button, and hidden inputs do not accept typed search text.
    if (
      inputType &&
      ["file", "checkbox", "radio", "button", "submit", "reset", "color", "range"].includes(
        inputType,
      )
    ) {
      return false;
    }
    return true;
  }
  if (el.isContentEditable) return true;
  const role = el.getAttribute?.("role")?.toLowerCase();
  if (role === "textbox" || role === "searchbox" || role === "combobox") return true;
  return Boolean(el.closest?.('[contenteditable="true"]'));
}

export function hasOpenOverlayDialog(doc?: Document): boolean {
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : undefined);
  if (!targetDoc) return false;
  return Boolean(
    targetDoc.querySelector(
      '[role="dialog"], [role="alertdialog"], [data-slot="drawer-content"][data-state="open"]',
    ),
  );
}

export function isCapturableSearchKey(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "isComposing">,
  ignoredKeys?: readonly string[],
): boolean {
  if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return false;
  if (!event.key || event.key.length !== 1) return false;
  if (DEFAULT_IGNORED_KEYS.has(event.key)) return false;
  if (ignoredKeys?.includes(event.key)) return false;
  return true;
}
