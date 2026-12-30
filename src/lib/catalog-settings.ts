import { useCallback, useEffect, useState } from "react";
import type { PriceKey } from "@/lib/inventory-utils";

export type CatalogLayoutMode = "grid_vertical" | "grid_horizontal" | "table_vertical";
export type CatalogFontSize = "sm" | "md" | "lg";
export type CatalogImageShape = "rounded" | "circle" | "card";

export type CatalogSettings = {
  defaultColumns: "2" | "3" | "4" | "5";
  showImages: boolean;
  defaultTier: PriceKey;
  inStockOnly: boolean;
  defaultValidityDays: number;
  defaultTerms: string;
  allowWhatsAppShare: boolean;
  allowPdfExport: boolean;
  autoOpenNewProductOnUnknownBarcode: boolean;
  autoIncreaseScannedQty: boolean;
  layoutMode: CatalogLayoutMode;
  fontSize: CatalogFontSize;
  imageShape: CatalogImageShape;
};

export const DEFAULT_CATALOG_SETTINGS: CatalogSettings = {
  defaultColumns: "3",
  showImages: true,
  defaultTier: "price",
  inStockOnly: false,
  defaultValidityDays: 30,
  defaultTerms: "الأسعار بالريال اليمني صالحة للفترة المحددة أعلاه، والتسليم من المستودع.",
  allowWhatsAppShare: true,
  allowPdfExport: true,
  autoOpenNewProductOnUnknownBarcode: true,
  autoIncreaseScannedQty: true,
  layoutMode: "grid_vertical",
  fontSize: "md",
  imageShape: "rounded",
};

const CATALOG_SETTINGS_STORAGE_PREFIX = "erp.catalog-settings.v1.";
export const CATALOG_SETTINGS_CHANGED_EVENT = "erp:catalog-settings-changed";

function storageKey(userId?: string | null): string {
  return `${CATALOG_SETTINGS_STORAGE_PREFIX}${userId?.trim() || "default"}`;
}

export function loadCatalogSettings(userId?: string | null): CatalogSettings {
  if (typeof window === "undefined") return { ...DEFAULT_CATALOG_SETTINGS };
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { ...DEFAULT_CATALOG_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<CatalogSettings>;
    return { ...DEFAULT_CATALOG_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_CATALOG_SETTINGS };
  }
}

export function saveCatalogSettings(
  userId: string | null | undefined,
  patch: Partial<CatalogSettings>,
): CatalogSettings {
  const current = loadCatalogSettings(userId);
  const next: CatalogSettings = { ...current, ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
      window.dispatchEvent(new Event(CATALOG_SETTINGS_CHANGED_EVENT));
    } catch {
      // ignore
    }
  }
  return next;
}

export function useCatalogSettings(userId?: string | null) {
  const [settings, setSettings] = useState<CatalogSettings>(() => loadCatalogSettings(userId));

  useEffect(() => {
    setSettings(loadCatalogSettings(userId));
    const sync = () => setSettings(loadCatalogSettings(userId));
    window.addEventListener(CATALOG_SETTINGS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CATALOG_SETTINGS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const update = useCallback(
    (patch: Partial<CatalogSettings>) => {
      const next = saveCatalogSettings(userId, patch);
      setSettings(next);
    },
    [userId],
  );

  const reset = useCallback(() => {
    const next = saveCatalogSettings(userId, DEFAULT_CATALOG_SETTINGS);
    setSettings(next);
  }, [userId]);

  return { settings, update, reset };
}

export function generateAiProductIllustration(productName: string, categoryName: string): string {
  const colors = [
    ["#3b82f6", "#1d4ed8"],
    ["#10b981", "#047857"],
    ["#8b5cf6", "#6d28d9"],
    ["#f59e0b", "#b45309"],
    ["#ec4899", "#be185d"],
    ["#06b6d4", "#0e7490"],
  ];
  const hash = (productName + categoryName).split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const [c1, c2] = colors[hash % colors.length]!;
  const firstLetter = productName.trim().charAt(0) || "ص";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    <defs>
      <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="100%" stop-color="${c2}" />
      </linearGradient>
    </defs>
    <rect width="200" height="200" rx="20" fill="url(#grad)" />
    <circle cx="100" cy="80" r="35" fill="rgba(255,255,255,0.2)" />
    <text x="100" y="92" font-family="system-ui, sans-serif" font-size="36" font-weight="bold" fill="#ffffff" text-anchor="middle">${firstLetter}</text>
    <text x="100" y="145" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#ffffff" text-anchor="middle">${escapeXml(productName.slice(0, 16))}</text>
    <text x="100" y="165" font-family="system-ui, sans-serif" font-size="11" fill="rgba(255,255,255,0.8)" text-anchor="middle">${escapeXml(categoryName.slice(0, 20))}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
