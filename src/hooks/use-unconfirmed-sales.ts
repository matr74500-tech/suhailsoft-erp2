import { useMemo, useSyncExternalStore } from "react";

const changed = "unconfirmed-sales-changed";
// If browser storage is unavailable, retain the warning for this running app session.
const fallback = new Map<string, string | null>();

function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(changed, refresh);
  };
}

function read(key: string): string | null {
  if (fallback.has(key)) return fallback.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    if (localStorage.getItem(key) !== value) throw new Error("storage did not persist");
    fallback.delete(key);
  } catch {
    fallback.set(key, value);
  }
  window.dispatchEvent(new Event(changed));
}

function parse(raw: string | null): string[] {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value) && value.every((id) => typeof id === "string" && Boolean(id)))
      return value;
  } catch {
    // Corrupt storage must not silently clear a posting warning.
  }
  return ["تعذّر قراءة معرّف الفاتورة"];
}

/** Keep only invoice IDs, scoped to the account, until the cashier verifies each outcome. */
export function useUnconfirmedSales(ownerId: string | undefined) {
  const key = `sales-unconfirmed:v1:${ownerId ?? ""}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => (ownerId ? read(key) : null),
    () => null,
  );
  const invoiceIds = useMemo(() => parse(raw), [raw]);
  function mark(invoiceId: string) {
    if (!ownerId) return;
    const current = parse(read(key));
    write(key, JSON.stringify([...new Set([...current, invoiceId])]));
  }
  function acknowledge(invoiceId: string) {
    if (!ownerId) return;
    const remaining = parse(read(key)).filter((id) => id !== invoiceId);
    write(key, remaining.length ? JSON.stringify(remaining) : null);
  }
  return {
    invoiceIds,
    mark,
    acknowledge,
    temporary: Boolean(ownerId && fallback.has(key) && invoiceIds.length),
  };
}
