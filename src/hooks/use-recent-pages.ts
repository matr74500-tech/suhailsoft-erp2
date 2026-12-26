import { useCallback, useEffect, useState } from "react";
import type { SectionId } from "@/lib/app-sections";

export interface RecentPageEntry {
  to: string;
  label: string;
  sectionId: SectionId;
}

const STORAGE_KEY = "erp_recent_pages_v1";
const MAX_RECENT_PAGES = 5;

function readStoredPages(): RecentPageEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is RecentPageEntry =>
        typeof entry === "object" &&
        entry !== null &&
        typeof entry.to === "string" &&
        typeof entry.label === "string" &&
        typeof entry.sectionId === "string",
    );
  } catch {
    return [];
  }
}

export function useRecentPages(current: RecentPageEntry | null) {
  const [pages, setPages] = useState<RecentPageEntry[]>(() => readStoredPages());
  const currentTo = current?.to;
  const currentLabel = current?.label;
  const currentSectionId = current?.sectionId;

  useEffect(() => {
    if (!currentTo || !currentLabel || !currentSectionId || currentTo === "/login") return;
    const entry: RecentPageEntry = {
      to: currentTo,
      label: currentLabel,
      sectionId: currentSectionId,
    };
    setPages((prev) => {
      const next = [entry, ...prev.filter((item) => item.to !== entry.to)].slice(
        0,
        MAX_RECENT_PAGES,
      );
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, [currentTo, currentLabel, currentSectionId]);

  const removePage = useCallback((to: string) => {
    setPages((prev) => {
      const next = prev.filter((item) => item.to !== to);
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  return { pages, removePage };
}
