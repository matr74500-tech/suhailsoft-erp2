import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import {
  hasOpenOverlayDialog,
  isCapturableSearchKey,
  isEditableElement,
} from "@/lib/keyboard-capture";

interface UseAutoFocusSearchOptions {
  enabled?: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (nextValue: string) => void;
  ignoredKeys?: readonly string[];
  onF8Scan?: (code: string) => void;
}

/**
 * Automatically focuses and appends typed characters (or unfocused F8 barcode
 * scans) into the target product search input when the user starts typing
 * outside any text input or open modal dialog.
 */
export function useAutoFocusSearch({
  enabled = true,
  inputRef,
  value,
  onChange,
  ignoredKeys,
  onF8Scan,
}: UseAutoFocusSearchOptions) {
  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  const f8BufferRef = useRef<string | null>(null);
  const f8TimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const resetF8 = () => {
    f8BufferRef.current = null;
    if (f8TimerRef.current) clearTimeout(f8TimerRef.current);
    f8TimerRef.current = undefined;
  };

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!enabled) return;
    if (hasOpenOverlayDialog()) return;
    const input = inputRef.current;
    if (!input || !input.isConnected || input.disabled || input.readOnly) return;

    // Handle F8-prefixed barcode scans that arrive while focus is NOT inside any editable field.
    if (event.key === "F8" && !isEditableElement(event.target)) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) {
        resetF8();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      f8BufferRef.current = "";
      if (f8TimerRef.current) clearTimeout(f8TimerRef.current);
      f8TimerRef.current = setTimeout(resetF8, 3000);
      return;
    }

    if (f8BufferRef.current !== null) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) {
        resetF8();
        return;
      }
      if (event.key === "Shift") return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        const code = f8BufferRef.current.trim();
        resetF8();
        if (code) {
          if (onF8Scan) {
            onF8Scan(code);
          } else {
            latestValueRef.current = code;
            onChange(code);
            input.focus();
          }
        }
        return;
      }
      if (event.key.length === 1 && f8BufferRef.current.length < 128) {
        event.preventDefault();
        event.stopPropagation();
        f8BufferRef.current += event.key;
        return;
      }
      resetF8();
    }

    if (isEditableElement(event.target)) return;
    if (!isCapturableSearchKey(event, ignoredKeys)) return;

    event.preventDefault();
    const nextValue = `${latestValueRef.current}${event.key}`;
    latestValueRef.current = nextValue;
    const nativeSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    if (nativeSetter) {
      nativeSetter.call(input, nextValue);
    }
    onChange(nextValue);
    input.focus();
    const len = nextValue.length;
    try {
      input.setSelectionRange(len, len);
    } catch {
      // ignore input types that do not support selection range
    }
    requestAnimationFrame(() => {
      if (document.activeElement === input) {
        const currentLen = input.value.length;
        try {
          input.setSelectionRange(currentLen, currentLen);
        } catch {
          // ignore input types that do not support selection range
        }
      }
    });
  });

  useEffect(() => {
    if (!enabled) {
      resetF8();
      return;
    }
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener, true);
    return () => {
      window.removeEventListener("keydown", listener, true);
      resetF8();
    };
  }, [enabled]);
}
