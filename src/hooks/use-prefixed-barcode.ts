import { useEffect, useEffectEvent, type RefObject } from "react";

/** F8 + barcode + Enter identifies scanner input without consuming typed payment amounts. */
export function usePrefixedBarcode(
  enabled: boolean,
  acceptedInputs: readonly RefObject<HTMLInputElement | null>[],
  onScan: (code: string) => void,
) {
  const scan = useEffectEvent(onScan);
  const isAccepted = useEffectEvent((target: EventTarget | null) =>
    acceptedInputs.some((ref) => ref.current === target),
  );
  useEffect(() => {
    if (!enabled) return;
    let buffer: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = () => {
      buffer = null;
      if (timer) clearTimeout(timer);
      timer = undefined;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) {
        reset();
        return;
      }
      if (event.key === "F8" && isAccepted(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        buffer = "";
        if (timer) clearTimeout(timer);
        timer = setTimeout(reset, 3000);
        return;
      }
      if (buffer === null) return;
      if (!isAccepted(event.target)) {
        reset();
        return;
      }
      if (event.key === "Shift") return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        const code = buffer.trim();
        reset();
        if (code) scan(code);
      } else if (event.key.length === 1 && buffer.length < 128) {
        event.preventDefault();
        event.stopPropagation();
        buffer += event.key;
      } else reset();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      reset();
    };
    // Effect Events always read the latest callbacks and must not restart the scanner buffer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
}
