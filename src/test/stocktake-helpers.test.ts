import { describe, expect, it } from "vitest";
import {
  buildStocktakeSessionJson,
  buildStocktakeSheetHtml,
  collectUniqueShelves,
  combineMajorMinorQty,
  computeStocktakeStats,
  filterStocktakeProducts,
  mergeStocktakeDrafts,
  parseStocktakeSessionJson,
  splitQtyToMajorMinor,
  type StocktakeProductLike,
} from "@/lib/stocktake-helpers";

const products: StocktakeProductLike[] = [
  {
    id: "p1",
    name: "سكر أبيض",
    code: "1001",
    barcode: "6281001",
    category_id: "c1",
    shelf: "A1",
    unit: "حبة",
    pack_capacity: 12,
    cost: 100,
  },
  {
    id: "p2",
    name: "شاي أحمر",
    code: "1002",
    barcode: "6281002",
    category_id: "c1",
    shelf: "B2",
    unit: "علبة",
    pack_capacity: 1,
    cost: 50,
  },
  {
    id: "p3",
    name: "أرز بسمتي",
    code: "1003",
    category_id: "c2",
    shelf: "",
    unit: "كيس",
    pack_capacity: 1,
    cost: 200,
  },
];

const stockMap: Record<string, number> = { p1: 10, p2: 5, p3: 20 };
const qtyFn = (id: string) => stockMap[id] ?? 0;

describe("stocktake-helpers", () => {
  it("collects unique sorted shelves and filters by category, shelf, and status", () => {
    expect(collectUniqueShelves(products)).toEqual(["A1", "B2"]);

    const drafts = { p1: "12", p2: "5" }; // p1 surplus +2, p2 matched, p3 uncounted
    expect(
      filterStocktakeProducts(products, {
        query: "",
        categoryId: "all",
        shelf: "all",
        statusFilter: "diff",
        drafts,
        qtyFn,
      }).map((p) => p.id),
    ).toEqual(["p1"]);

    expect(
      filterStocktakeProducts(products, {
        query: "",
        categoryId: "all",
        shelf: "__none",
        statusFilter: "uncounted",
        drafts,
        qtyFn,
      }).map((p) => p.id),
    ).toEqual(["p3"]);
  });

  it("computes accurate progress and cost variance stats", () => {
    const drafts = { p1: "12", p2: "3" }; // p1 +2 (+200), p2 -2 (-100)
    const stats = computeStocktakeStats(products, drafts, qtyFn);
    expect(stats.total).toBe(3);
    expect(stats.counted).toBe(2);
    expect(stats.progressPct).toBe(67);
    expect(stats.surplusCount).toBe(1);
    expect(stats.shortageCount).toBe(1);
    expect(stats.surplusValue).toBe(200);
    expect(stats.shortageValue).toBe(100);
    expect(stats.netValue).toBe(100);
  });

  it("converts major carton and minor piece counts accurately", () => {
    expect(combineMajorMinorQty("3", "5", 12)).toBe("41");
    expect(combineMajorMinorQty("", "", 12)).toBe("");
    expect(splitQtyToMajorMinor("41", 12)).toEqual({ major: "3", minor: "5" });
    expect(splitQtyToMajorMinor("24", 12)).toEqual({ major: "2", minor: "" });
  });

  it("exports, parses, and merges multi-device stocktake sessions with sum/max/replace", () => {
    const json = buildStocktakeSessionJson({
      warehouseId: "w1",
      warehouseName: "المستودع الرئيسي",
      kind: "count",
      exportedBy: "أحمد",
      drafts: { p1: "4", p2: "6" },
      products,
    });
    const parsed = parseStocktakeSessionJson(json);
    expect(parsed.items).toHaveLength(2);

    const sumMerged = mergeStocktakeDrafts({ p1: "5" }, parsed.items, products, "sum");
    expect(sumMerged.merged).toEqual({ p1: "9", p2: "6" });
    expect(sumMerged.matchedCount).toBe(2);

    const maxMerged = mergeStocktakeDrafts({ p1: "5" }, parsed.items, products, "max");
    expect(maxMerged.merged).toEqual({ p1: "5", p2: "6" });

    const replaceMerged = mergeStocktakeDrafts({ p1: "5" }, parsed.items, products, "replace");
    expect(replaceMerged.merged).toEqual({ p1: "4", p2: "6" });

    // Matches by barcode even when product_id differs
    const byBarcode = mergeStocktakeDrafts(
      {},
      [{ product_id: "other-device-id", barcode: "6281002", quantity: 7 }],
      products,
      "sum",
    );
    expect(byBarcode.merged).toEqual({ p2: "7" });
  });

  it("renders blind count sheet without leaking book quantity", () => {
    const html = buildStocktakeSheetHtml({
      title: "ورقة جرد",
      warehouseName: "الرئيسي",
      kindLabel: "جرد فعلي",
      blind: true,
      showCost: false,
      rows: [
        {
          code: "1001",
          barcode: "6281001",
          name: "سكر أبيض",
          shelf: "A1",
          unit: "حبة",
          bookQty: 99,
          countedQty: "",
          diff: null,
          costVariance: null,
        },
      ],
    });
    expect(html).toContain("سكر أبيض");
    expect(html).not.toContain("99");
    expect(html).not.toContain("الرصيد الدفتري");
  });
});
