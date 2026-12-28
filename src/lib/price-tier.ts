import type { PriceKey } from "./inventory-utils";
import { unitFactor } from "./product-units";

export type PriceTierStatus = "below_special" | "below_retail" | "normal";

export interface PriceTierEvaluation {
  status: PriceTierStatus;
  specialFloor: number;
  retailPrice: number;
  message: string | null;
}

export type PriceTierProduct = Partial<Record<PriceKey, number | null>>;

export type TieredProduct = PriceTierProduct & {
  pack_capacity?: number | null;
  unit?: string | null;
};

/** Tier metadata ordered from lowest floor (special) to highest (retail). */
export const PRICE_TIER_META: readonly { key: PriceKey; label: string }[] = [
  { key: "price_special", label: "سعر خاص" },
  { key: "price_bulk", label: "جملة الجملة" },
  { key: "price_wholesale", label: "جملة" },
  { key: "price_half", label: "نصف جملة" },
  { key: "price", label: "تجزئة" },
] as const;

/** Descending retail-to-special cycle order for F6 keyboard tier switching. */
export const PRICE_TIER_SWITCH_ORDER: readonly PriceKey[] = [
  "price",
  "price_half",
  "price_wholesale",
  "price_bulk",
  "price_special",
] as const;

export const PRICE_TIER_ORDER_LABEL = PRICE_TIER_META.map((t) => t.label).join(" ← ");

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function safePositive(value: unknown): number {
  const num = Number(value ?? 0);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function getPriceTierLabel(tier: PriceKey | string | null | undefined): string {
  return PRICE_TIER_META.find((t) => t.key === tier)?.label ?? "تجزئة";
}

export function cyclePriceTier(current: PriceKey, direction: "next" | "prev" = "next"): PriceKey {
  const idx = PRICE_TIER_SWITCH_ORDER.indexOf(current);
  const start = idx >= 0 ? idx : 0;
  const len = PRICE_TIER_SWITCH_ORDER.length;
  const nextIdx = direction === "prev" ? (start - 1 + len) % len : (start + 1) % len;
  return PRICE_TIER_SWITCH_ORDER[nextIdx] ?? "price";
}

export interface ConfiguredTierOption {
  key: PriceKey;
  label: string;
  unitPrice: number;
}

/**
 * Returns all positive configured price tiers for a product, scaled by `unitName`,
 * sorted ascending by price (with lowest-tier priority on ties).
 */
export function getConfiguredProductTiers(
  product: TieredProduct,
  unitName?: string | null,
): ConfiguredTierOption[] {
  const factor = unitName ? unitFactor(product, unitName) : 1;
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;

  const list: (ConfiguredTierOption & { order: number })[] = [];
  PRICE_TIER_META.forEach((meta, order) => {
    const raw = safePositive(product[meta.key]);
    if (raw > 0) {
      list.push({
        key: meta.key,
        label: meta.label,
        unitPrice: round2(raw * safeFactor),
        order,
      });
    }
  });

  list.sort((a, b) => a.unitPrice - b.unitPrice || a.order - b.order);
  return list.map(({ key, label, unitPrice }) => ({ key, label, unitPrice }));
}

/**
 * Resolves the unit price for a requested tier. If that tier has no positive price
 * on the product, falls back to retail (`price`) or the highest configured tier so
 * zero/unconfigured tiers never zero out an invoice line.
 */
export function resolveProductTierPrice(
  product: TieredProduct,
  requestedTier: PriceKey,
  unitName?: string | null,
): { tier: PriceKey; label: string; unitPrice: number } {
  const factor = unitName ? unitFactor(product, unitName) : 1;
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;

  const requestedRaw = safePositive(product[requestedTier]);
  if (requestedRaw > 0) {
    return {
      tier: requestedTier,
      label: getPriceTierLabel(requestedTier),
      unitPrice: round2(requestedRaw * safeFactor),
    };
  }

  const retailRaw = safePositive(product.price);
  if (retailRaw > 0) {
    return {
      tier: "price",
      label: getPriceTierLabel("price"),
      unitPrice: round2(retailRaw * safeFactor),
    };
  }

  const configured = getConfiguredProductTiers(product, unitName);
  const highest = configured[configured.length - 1];
  if (highest) {
    return { tier: highest.key, label: highest.label, unitPrice: highest.unitPrice };
  }

  return { tier: "price", label: getPriceTierLabel("price"), unitPrice: 0 };
}

/**
 * Returns the lowest allowed price tier for a product, honoring both the lowest
 * positive configured tier and the mandatory `price_special` floor enforced by the DB.
 */
export function getLowestConfiguredTier(
  product: TieredProduct,
  unitName?: string | null,
): { tier: PriceKey; label: string; unitPrice: number } {
  const factor = unitName ? unitFactor(product, unitName) : 1;
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const specialRaw = safePositive(product.price_special);
  const specialFloor = specialRaw > 0 ? round2(specialRaw * safeFactor) : 0;

  const configured = getConfiguredProductTiers(product, unitName);
  if (configured.length === 0) {
    return { tier: "price", label: getPriceTierLabel("price"), unitPrice: specialFloor };
  }

  const validFloorTiers =
    specialFloor > 0 ? configured.filter((t) => t.unitPrice + 0.0001 >= specialFloor) : configured;
  const lowest = validFloorTiers[0];
  if (lowest) {
    return {
      tier: lowest.key,
      label: lowest.label,
      unitPrice: Math.max(lowest.unitPrice, specialFloor),
    };
  }

  return {
    tier: "price_special",
    label: getPriceTierLabel("price_special"),
    unitPrice: specialFloor,
  };
}

/**
 * Classifies a unit sale price to the price tier it belongs to on this product.
 * Exact matches resolve directly (preferring `preferredTier` or retail on ties);
 * intermediate prices resolve to the nearest configured tier with a downward
 * tie-break toward the discounted tier.
 */
export function classifyPriceToTier(
  product: TieredProduct,
  unitPrice: number,
  unitName?: string | null,
  preferredTier: PriceKey = "price",
): { tier: PriceKey; label: string; exact: boolean } {
  const configured = getConfiguredProductTiers(product, unitName);
  if (configured.length === 0) {
    return { tier: preferredTier, label: getPriceTierLabel(preferredTier), exact: false };
  }

  const exactMatches = configured.filter((t) => Math.abs(t.unitPrice - unitPrice) <= 0.01);
  if (exactMatches.length > 0) {
    const picked =
      exactMatches.find((t) => t.key === preferredTier) ??
      exactMatches.find((t) => t.key === "price") ??
      exactMatches[0]!;
    return { tier: picked.key, label: picked.label, exact: true };
  }

  const first = configured[0]!;
  if (unitPrice <= first.unitPrice) {
    return { tier: first.key, label: first.label, exact: false };
  }

  const last = configured[configured.length - 1]!;
  if (unitPrice >= last.unitPrice) {
    return { tier: last.key, label: last.label, exact: false };
  }

  for (let i = 0; i < configured.length - 1; i++) {
    const lower = configured[i]!;
    const upper = configured[i + 1]!;
    if (unitPrice >= lower.unitPrice && unitPrice <= upper.unitPrice) {
      const distLower = unitPrice - lower.unitPrice;
      const distUpper = upper.unitPrice - unitPrice;
      const chosen = distLower <= distUpper + 0.0001 ? lower : upper;
      return { tier: chosen.key, label: chosen.label, exact: false };
    }
  }

  return { tier: first.key, label: first.label, exact: false };
}

/** Evaluates a unit sale price against the tier order: special → bulk → wholesale → half → retail. */
export function evaluatePriceTier(
  product: PriceTierProduct,
  currentPrice: number,
  factor = 1,
): PriceTierEvaluation {
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const rawSpecial = Number(product.price_special ?? 0);
  const rawRetail = Number(product.price ?? 0);
  const specialFloor = Number.isFinite(rawSpecial) && rawSpecial > 0 ? rawSpecial * safeFactor : 0;
  const retailPrice = Number.isFinite(rawRetail) && rawRetail > 0 ? rawRetail * safeFactor : 0;

  if (specialFloor > 0 && currentPrice + 0.0001 < specialFloor) {
    return {
      status: "below_special",
      specialFloor,
      retailPrice,
      message: `أقل من الحد الأدنى (سعر خاص: ${specialFloor.toFixed(2)})`,
    };
  }

  if (retailPrice > 0 && currentPrice + 0.0001 < retailPrice) {
    const floorHint = specialFloor > 0 ? ` — فوق السعر الخاص (${specialFloor.toFixed(2)})` : "";
    return {
      status: "below_retail",
      specialFloor,
      retailPrice,
      message: `أقل من التجزئة (${retailPrice.toFixed(2)})${floorHint}`,
    };
  }

  return {
    status: "normal",
    specialFloor,
    retailPrice,
    message: null,
  };
}

export interface NegotiableCartLine {
  id: string;
  product: TieredProduct;
  qty: number;
  price: number;
  tier: PriceKey;
  unitName?: string | null;
  lineDiscountPct?: number;
  lineDiscountYER?: number;
}

export interface NegotiatedCartLine {
  id: string;
  qty: number;
  unitPrice: number;
  tier: PriceKey;
  tierLabel: string;
  exactTierMatch: boolean;
  minUnitPrice: number;
  lineDiscountYER: number;
  lineTaxYER: number;
  lineTotal: number;
}

export interface NegotiateCartOptions {
  receivedAmount: number | null;
  onCredit?: boolean;
  canOverridePrice?: boolean;
  invoiceDiscountMode?: "percent" | "amount";
  invoiceDiscountPct?: number;
  invoiceDiscountYER?: number;
  computeInvoiceDiscount?: (beforeInvoiceDiscount: number) => number;
  taxMode?: "none" | "header" | "line";
  taxRate?: number;
}

export interface NegotiatedCartResult {
  status: "sufficient" | "adjusted" | "below_min";
  baseTotal: number;
  minTotal: number;
  effectiveTotal: number;
  effectiveSubtotal: number;
  effectiveLineDiscount: number;
  effectiveInvoiceDiscount: number;
  effectiveTax: number;
  targetReceivedAmount: number;
  shortfallToMin: number;
  lines: NegotiatedCartLine[];
}

function lineDiscountForPrice(
  price: number,
  qty: number,
  lineDiscountPct: number,
  fixedDiscountYER: number,
): number {
  if (lineDiscountPct > 0) {
    return round2((price * qty * lineDiscountPct) / 100);
  }
  return Math.max(0, Math.min(round2(price * qty), fixedDiscountYER));
}

function computeTotalsSummary(
  lineEntries: readonly {
    id: string;
    qty: number;
    unitPrice: number;
    tier: PriceKey;
    tierLabel: string;
    exactTierMatch: boolean;
    minUnitPrice: number;
    lineDiscountPct: number;
    fixedDiscountYER: number;
  }[],
  options: NegotiateCartOptions,
) {
  const taxRate = Math.max(0, Number(options.taxRate ?? 0) || 0);
  const taxMode = options.taxMode ?? "none";

  let subtotal = 0;
  let lineDiscountSum = 0;
  let lineTaxSum = 0;

  const builtLines: NegotiatedCartLine[] = lineEntries.map((entry) => {
    const lineGross = entry.unitPrice * entry.qty;
    const lineDiscountYER = lineDiscountForPrice(
      entry.unitPrice,
      entry.qty,
      entry.lineDiscountPct,
      entry.fixedDiscountYER,
    );
    const net = Math.max(0, lineGross - lineDiscountYER);
    const lineTaxYER = taxMode === "line" && taxRate > 0 ? round2((net * taxRate) / 100) : 0;

    subtotal += lineGross;
    lineDiscountSum += lineDiscountYER;
    lineTaxSum += lineTaxYER;

    return {
      id: entry.id,
      qty: entry.qty,
      unitPrice: entry.unitPrice,
      tier: entry.tier,
      tierLabel: entry.tierLabel,
      exactTierMatch: entry.exactTierMatch,
      minUnitPrice: entry.minUnitPrice,
      lineDiscountYER,
      lineTaxYER,
      lineTotal: net + lineTaxYER,
    };
  });

  const beforeInvoiceDiscount = Math.max(0, subtotal - lineDiscountSum);
  const rawInvoiceDiscount = options.computeInvoiceDiscount
    ? options.computeInvoiceDiscount(beforeInvoiceDiscount)
    : options.invoiceDiscountMode === "percent"
      ? round2((beforeInvoiceDiscount * (options.invoiceDiscountPct ?? 0)) / 100)
      : Number(options.invoiceDiscountYER ?? 0) || 0;
  const invoiceDiscount = Math.max(0, Math.min(beforeInvoiceDiscount, rawInvoiceDiscount));
  const afterInvoiceDiscount = Math.max(0, beforeInvoiceDiscount - invoiceDiscount);
  const tax =
    taxMode === "header" && taxRate > 0
      ? round2((afterInvoiceDiscount * taxRate) / 100)
      : taxMode === "line"
        ? lineTaxSum
        : 0;
  const total = afterInvoiceDiscount + tax;

  return {
    lines: builtLines,
    subtotal,
    lineDiscountSum,
    beforeInvoiceDiscount,
    invoiceDiscount,
    tax,
    total,
  };
}

/**
 * Evaluates a cart against a cashier's `receivedAmount`.
 * Allows selling below the active tier total whenever `receivedAmount >= minTotal`
 * (the sum of the cart's lowest configured price tiers), adjusting unit prices
 * within `[minUnitPrice, currentUnitPrice]` and assigning each item the tier
 * it belongs to based on the resulting unit price.
 */
export function negotiateCartFromReceivedAmount(
  cart: readonly NegotiableCartLine[],
  options: NegotiateCartOptions,
): NegotiatedCartResult {
  const canOverride = options.canOverridePrice ?? true;

  const baseEntries = cart.map((line) => {
    const lowest = getLowestConfiguredTier(line.product, line.unitName);
    const minUnitPrice = lowest.unitPrice > 0 ? Math.min(line.price, lowest.unitPrice) : line.price;
    const classified = classifyPriceToTier(line.product, line.price, line.unitName, line.tier);
    return {
      id: line.id,
      product: line.product,
      unitName: line.unitName,
      qty: line.qty,
      unitPrice: line.price,
      tier: line.tier,
      tierLabel: getPriceTierLabel(line.tier) || classified.label,
      exactTierMatch: classified.exact,
      minUnitPrice,
      lineDiscountPct: Number(line.lineDiscountPct ?? 0) || 0,
      fixedDiscountYER: Number(line.lineDiscountYER ?? 0) || 0,
    };
  });

  const minEntries = baseEntries.map((entry) => {
    const lowest = getLowestConfiguredTier(entry.product, entry.unitName);
    return {
      ...entry,
      unitPrice: entry.minUnitPrice,
      tier: lowest.tier,
      tierLabel: lowest.label,
      exactTierMatch: true,
    };
  });

  const baseSummary = computeTotalsSummary(baseEntries, options);
  const minSummary = computeTotalsSummary(minEntries, options);

  const received = options.receivedAmount;
  if (
    cart.length === 0 ||
    options.onCredit ||
    received === null ||
    !Number.isFinite(received) ||
    received + 0.0001 >= baseSummary.total
  ) {
    return {
      status: "sufficient",
      baseTotal: baseSummary.total,
      minTotal: minSummary.total,
      effectiveTotal: baseSummary.total,
      effectiveSubtotal: baseSummary.subtotal,
      effectiveLineDiscount: baseSummary.lineDiscountSum,
      effectiveInvoiceDiscount: baseSummary.invoiceDiscount,
      effectiveTax: baseSummary.tax,
      targetReceivedAmount: received ?? baseSummary.total,
      shortfallToMin: 0,
      lines: baseSummary.lines,
    };
  }

  if (received + 0.0001 < minSummary.total) {
    return {
      status: "below_min",
      baseTotal: baseSummary.total,
      minTotal: minSummary.total,
      effectiveTotal: baseSummary.total,
      effectiveSubtotal: baseSummary.subtotal,
      effectiveLineDiscount: baseSummary.lineDiscountSum,
      effectiveInvoiceDiscount: baseSummary.invoiceDiscount,
      effectiveTax: baseSummary.tax,
      targetReceivedAmount: received,
      shortfallToMin: round2(minSummary.total - received),
      lines: baseSummary.lines,
    };
  }

  const taxRate = Math.max(0, Number(options.taxRate ?? 0) || 0);
  const hasTax = (options.taxMode === "header" || options.taxMode === "line") && taxRate > 0;
  const clampedTarget = Math.max(minSummary.total, Math.min(baseSummary.total, received));
  const targetTaxable = hasTax ? clampedTarget / (1 + taxRate / 100) : clampedTarget;

  let targetBeforeInvoiceDiscount: number;
  if (!options.computeInvoiceDiscount && options.invoiceDiscountMode === "percent") {
    const pct = Math.max(0, Math.min(99.99, Number(options.invoiceDiscountPct ?? 0) || 0));
    targetBeforeInvoiceDiscount = pct > 0 ? targetTaxable / (1 - pct / 100) : targetTaxable;
  } else {
    targetBeforeInvoiceDiscount = targetTaxable + baseSummary.invoiceDiscount;
  }

  const basePreDisc = baseSummary.beforeInvoiceDiscount;
  const minPreDisc = minSummary.beforeInvoiceDiscount;
  const clampedPreDisc = Math.max(minPreDisc, Math.min(basePreDisc, targetBeforeInvoiceDiscount));
  const ratio =
    basePreDisc > minPreDisc
      ? Math.max(0, Math.min(1, (clampedPreDisc - minPreDisc) / (basePreDisc - minPreDisc)))
      : 0;

  let adjustedEntries = baseEntries.map((entry, idx) => {
    const baseLineNet = baseSummary.lines[idx]!.lineTotal - baseSummary.lines[idx]!.lineTaxYER;
    const minLineNet = minSummary.lines[idx]!.lineTotal - minSummary.lines[idx]!.lineTaxYER;
    const targetLineNet = minLineNet + ratio * (baseLineNet - minLineNet);

    const discountMultiplier =
      entry.lineDiscountPct > 0 ? Math.max(0.01, 1 - entry.lineDiscountPct / 100) : 1;
    const rawUnitPrice =
      entry.qty > 0
        ? entry.lineDiscountPct > 0
          ? targetLineNet / (entry.qty * discountMultiplier)
          : (targetLineNet + entry.fixedDiscountYER) / entry.qty
        : entry.unitPrice;

    const clampedUnitPrice = Math.max(entry.minUnitPrice, Math.min(entry.unitPrice, rawUnitPrice));

    if (!canOverride) {
      const configured = getConfiguredProductTiers(entry.product, entry.unitName).filter(
        (t) =>
          t.unitPrice + 0.0001 >= entry.minUnitPrice && t.unitPrice <= clampedUnitPrice + 0.0001,
      );
      const snapped = configured[configured.length - 1];
      const finalPrice = snapped ? snapped.unitPrice : entry.minUnitPrice;
      const tierInfo = snapped
        ? { tier: snapped.key, label: snapped.label, exact: true }
        : classifyPriceToTier(entry.product, finalPrice, entry.unitName, entry.tier);
      return {
        ...entry,
        unitPrice: finalPrice,
        tier: tierInfo.tier,
        tierLabel: tierInfo.label,
        exactTierMatch: tierInfo.exact,
      };
    }

    const roundedPrice = Math.max(
      entry.minUnitPrice,
      Math.min(entry.unitPrice, round2(clampedUnitPrice)),
    );
    const tierInfo = classifyPriceToTier(entry.product, roundedPrice, entry.unitName, entry.tier);

    return {
      ...entry,
      unitPrice: roundedPrice,
      tier: tierInfo.tier,
      tierLabel: tierInfo.label,
      exactTierMatch: tierInfo.exact,
    };
  });

  let adjustedSummary = computeTotalsSummary(adjustedEntries, options);

  // Guard against 0.01 rounding overshoot so total never exceeds entered receivedAmount
  if (canOverride && adjustedSummary.total > clampedTarget + 0.0001) {
    adjustedEntries = adjustedEntries.map((entry, idx) => {
      if (adjustedSummary.total <= clampedTarget + 0.0001) return entry;
      const excess = adjustedSummary.total - clampedTarget;
      const factor = hasTax ? 1 + taxRate / 100 : 1;
      const stepDown = Math.ceil((excess / (Math.max(1, entry.qty) * factor)) * 100) / 100;
      const candidate = Math.max(entry.minUnitPrice, round2(entry.unitPrice - stepDown));
      if (candidate >= entry.unitPrice) return entry;
      const tierInfo = classifyPriceToTier(entry.product, candidate, entry.unitName, entry.tier);
      const updated = {
        ...entry,
        unitPrice: candidate,
        tier: tierInfo.tier,
        tierLabel: tierInfo.label,
        exactTierMatch: tierInfo.exact,
      };
      // Re-evaluate remaining lines against updated total
      adjustedEntries[idx] = updated;
      adjustedSummary = computeTotalsSummary(adjustedEntries, options);
      return updated;
    });
    adjustedSummary = computeTotalsSummary(adjustedEntries, options);
  }

  return {
    status: "adjusted",
    baseTotal: baseSummary.total,
    minTotal: minSummary.total,
    effectiveTotal: adjustedSummary.total,
    effectiveSubtotal: adjustedSummary.subtotal,
    effectiveLineDiscount: adjustedSummary.lineDiscountSum,
    effectiveInvoiceDiscount: adjustedSummary.invoiceDiscount,
    effectiveTax: adjustedSummary.tax,
    targetReceivedAmount: clampedTarget,
    shortfallToMin: 0,
    lines: adjustedSummary.lines,
  };
}
