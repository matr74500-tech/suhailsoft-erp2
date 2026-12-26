import { useCallback, useEffect, useState } from "react";

const STORAGE_PREFIX = "erp_grid_prefs_v1:";

export type GridPreferences<TTab extends string> = {
  visibleColumns: Record<TTab, string[]>;
  pageSize: number;
  sortBy: string;
  sortDesc: boolean;
};

function storageKey(gridId: string, userId?: string | null) {
  return `${STORAGE_PREFIX}${gridId}:${userId || "anon"}`;
}

export function readGridPreferences<TTab extends string>(
  gridId: string,
  userId: string | null | undefined,
  defaults: GridPreferences<TTab>,
  validTabs: readonly TTab[],
): GridPreferences<TTab> {
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(storageKey(gridId, userId));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GridPreferences<TTab>>;
    const nextCols = { ...defaults.visibleColumns };
    if (parsed.visibleColumns && typeof parsed.visibleColumns === "object") {
      for (const tab of validTabs) {
        const list = parsed.visibleColumns[tab];
        if (
          Array.isArray(list) &&
          list.every((item) => typeof item === "string") &&
          list.length > 0
        ) {
          nextCols[tab] = list;
        }
      }
    }
    const pageSize =
      typeof parsed.pageSize === "number" && [25, 50, 100].includes(parsed.pageSize)
        ? parsed.pageSize
        : defaults.pageSize;
    const sortBy =
      typeof parsed.sortBy === "string" && parsed.sortBy.trim() ? parsed.sortBy : defaults.sortBy;
    const sortDesc = typeof parsed.sortDesc === "boolean" ? parsed.sortDesc : defaults.sortDesc;
    return {
      visibleColumns: nextCols,
      pageSize,
      sortBy,
      sortDesc,
    };
  } catch {
    return defaults;
  }
}

export function writeGridPreferences<TTab extends string>(
  gridId: string,
  userId: string | null | undefined,
  prefs: GridPreferences<TTab>,
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(gridId, userId), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private mode failures gracefully
  }
}

export function clearGridPreferences(gridId: string, userId?: string | null) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(gridId, userId));
  } catch {
    // Ignore storage failures
  }
}

export function useGridPreferences<TTab extends string>(
  gridId: string,
  userId: string | null | undefined,
  defaults: GridPreferences<TTab>,
  validTabs: readonly TTab[],
) {
  const [prefs, setPrefs] = useState<GridPreferences<TTab>>(() =>
    readGridPreferences(gridId, userId, defaults, validTabs),
  );

  // Sync when user identity loads or changes
  useEffect(() => {
    setPrefs(readGridPreferences(gridId, userId, defaults, validTabs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridId, userId]);

  const updatePrefs = useCallback(
    (updater: (prev: GridPreferences<TTab>) => GridPreferences<TTab>) => {
      setPrefs((prev) => {
        const next = updater(prev);
        writeGridPreferences(gridId, userId, next);
        return next;
      });
    },
    [gridId, userId],
  );

  const resetPrefs = useCallback(() => {
    clearGridPreferences(gridId, userId);
    setPrefs(defaults);
  }, [gridId, userId, defaults]);

  return { prefs, updatePrefs, resetPrefs };
}
