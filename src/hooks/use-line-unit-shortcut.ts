import { useEffect, useEffectEvent, useRef, useState } from "react";
import { hasOpenOverlayDialog } from "@/lib/keyboard-capture";

interface UseLineUnitShortcutOptions {
  enabled: boolean;
  lineCount: number;
  selectedIndex: number; // 0-based index of currently selected line, or -1 if none
  onCycleLine: (index: number, direction: "next" | "prev") => void;
  chordWindowMs?: number;
  singleTapDelayMs?: number;
}

/**
 * Dedicated `F7` shortcut for cycling sale line units (حبة، درزن، نص درزن، شدة، باكت، كرتون):
 * - Press `F7` then a digit `1`–`9` to immediately cycle that specific row (e.g. `F7` then `3` = row #3).
 * - Press `F7` while a row is selected by mouse click to cycle that row immediately after a short chord window
 *   (or double-tap `F7` to cycle immediately without delay).
 * - Hold `Shift+F7` to cycle backwards.
 */
export function useLineUnitShortcut({
  enabled,
  lineCount,
  selectedIndex,
  onCycleLine,
  chordWindowMs = 1800,
  singleTapDelayMs = 380,
}: UseLineUnitShortcutOptions) {
  const [awaitingDigit, setAwaitingDigit] = useState(false);
  const armedRef = useRef(false);
  const directionRef = useRef<"next" | "prev">("next");
  const chordTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clearTimers = () => {
    if (chordTimerRef.current) clearTimeout(chordTimerRef.current);
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    chordTimerRef.current = undefined;
    singleTapTimerRef.current = undefined;
  };

  const disarm = () => {
    clearTimers();
    armedRef.current = false;
    setAwaitingDigit(false);
  };

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!enabled || lineCount <= 0) {
      if (armedRef.current) disarm();
      return;
    }
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (hasOpenOverlayDialog()) return;
    if (event.target instanceof Element && event.target.closest("[data-service-order-dialog]")) {
      return;
    }

    // Pressing F7 arms row-number chord (or cycles selected row on double-tap / delay)
    if (event.key === "F7" && !event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      const dir: "next" | "prev" = event.shiftKey ? "prev" : "next";
      directionRef.current = dir;

      if (armedRef.current && selectedIndex >= 0 && selectedIndex < lineCount) {
        // Double-tap F7 cycles selected line immediately and keeps armed for fast repeated tapping
        clearTimers();
        onCycleLine(selectedIndex, dir);
        chordTimerRef.current = setTimeout(disarm, chordWindowMs);
        return;
      }

      clearTimers();
      armedRef.current = true;
      setAwaitingDigit(true);

      if (selectedIndex >= 0 && selectedIndex < lineCount) {
        singleTapTimerRef.current = setTimeout(() => {
          singleTapTimerRef.current = undefined;
          onCycleLine(selectedIndex, dir);
          disarm();
        }, singleTapDelayMs);
      }

      chordTimerRef.current = setTimeout(disarm, chordWindowMs);
      return;
    }

    // While armed, a digit 1-9 immediately switches that 1-based row number
    if (armedRef.current) {
      if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        const targetIndex = Number(event.key) - 1;
        const dir = directionRef.current;
        disarm();
        if (targetIndex < lineCount) {
          onCycleLine(targetIndex, dir);
        }
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        disarm();
        return;
      }
      if (event.key !== "Shift") {
        disarm();
      }
    }
  });

  useEffect(() => {
    if (!enabled) {
      disarm();
      return;
    }
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener, true);
    return () => {
      window.removeEventListener("keydown", listener, true);
      disarm();
    };
    // EffectEvent always reads the latest callbacks/state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { awaitingDigit };
}
