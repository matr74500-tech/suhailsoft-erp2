import { beforeEach, describe, expect, it } from "vitest";
import {
  clearGridPreferences,
  readGridPreferences,
  writeGridPreferences,
  type GridPreferences,
} from "@/hooks/use-grid-preferences";
import { Route as PurchasesRoute } from "@/routes/purchases";
import { Route as ReturnsRoute } from "@/routes/returns";
import { Route as SupplierReturnsRoute } from "@/routes/supplier-returns";
import { Route as CustomersRoute } from "@/routes/customers";

const TABS = ["sales", "returns"] as const;
type TestTab = (typeof TABS)[number];

const DEFAULTS: GridPreferences<TestTab> = {
  visibleColumns: {
    sales: ["number", "customer_name", "total_yer"],
    returns: ["number", "customer_name"],
  },
  pageSize: 50,
  sortBy: "created_at",
  sortDesc: true,
};

describe("smart grid memory preferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists per-user column visibility, sort, and page size and restores defaults cleanly", () => {
    const custom: GridPreferences<TestTab> = {
      visibleColumns: {
        sales: ["number", "total_yer"],
        returns: ["number"],
      },
      pageSize: 100,
      sortBy: "total_yer",
      sortDesc: false,
    };

    writeGridPreferences("documents_review", "user-a", custom);

    expect(readGridPreferences("documents_review", "user-a", DEFAULTS, TABS)).toEqual(custom);
    expect(readGridPreferences("documents_review", "user-b", DEFAULTS, TABS)).toEqual(DEFAULTS);

    clearGridPreferences("documents_review", "user-a");
    expect(readGridPreferences("documents_review", "user-a", DEFAULTS, TABS)).toEqual(DEFAULTS);
  });

  it("falls back safely when stored JSON is corrupt or page size is unsupported", () => {
    window.localStorage.setItem("erp_grid_prefs_v1:documents_review:user-a", "{bad-json");
    expect(readGridPreferences("documents_review", "user-a", DEFAULTS, TABS)).toEqual(DEFAULTS);

    window.localStorage.setItem(
      "erp_grid_prefs_v1:documents_review:user-a",
      JSON.stringify({
        visibleColumns: { sales: [] },
        pageSize: 999,
        sortBy: "",
      }),
    );
    expect(readGridPreferences("documents_review", "user-a", DEFAULTS, TABS)).toEqual(DEFAULTS);
  });
});

type SearchFn = (search: Record<string, unknown>) => Record<string, unknown>;

describe("connected workflow search params validation", () => {
  it("validates productId, supplierName, and poId on /purchases", () => {
    const validate = PurchasesRoute.options.validateSearch as SearchFn;
    const validPoId = "123e4567-e89b-12d3-a456-426614174000";
    expect(
      validate({ productId: " prod-1 ", supplierName: " مورد الرياض ", poId: validPoId }),
    ).toEqual({
      invoiceId: undefined,
      productId: "prod-1",
      supplierName: "مورد الرياض",
      poId: validPoId,
    });
    expect(validate({ productId: "   ", supplierName: "", poId: "bad-po" })).toEqual({
      invoiceId: undefined,
      productId: undefined,
      supplierName: undefined,
      poId: undefined,
    });
  });

  it("validates UUID invoiceId on /returns", () => {
    const validate = ReturnsRoute.options.validateSearch as SearchFn;
    const validId = "123e4567-e89b-12d3-a456-426614174000";
    expect(validate({ invoiceId: validId })).toEqual({ invoiceId: validId });
    expect(validate({ invoiceId: "not-a-uuid" })).toEqual({ invoiceId: undefined });
  });

  it("validates UUID invoiceId on /supplier-returns", () => {
    const validate = SupplierReturnsRoute.options.validateSearch as SearchFn;
    const validId = "123e4567-e89b-12d3-a456-426614174000";
    expect(validate({ invoiceId: validId })).toEqual({ invoiceId: validId });
    expect(validate({ invoiceId: "bad-id" })).toEqual({ invoiceId: undefined });
  });

  it("validates voucher prefillCustomerId and positive amount on /customers", () => {
    const validate = CustomersRoute.options.validateSearch as SearchFn;
    const custId = "123e4567-e89b-12d3-a456-426614174000";
    expect(
      validate({
        voucher: "receipt",
        prefillCustomerId: custId,
        amount: "2500",
      }),
    ).toEqual({
      customerId: undefined,
      voucherId: undefined,
      voucher: "receipt",
      prefillCustomerId: custId,
      amount: "2500",
    });
    expect(validate({ voucher: "receipt", amount: "-50" })).toEqual({
      customerId: undefined,
      voucherId: undefined,
      voucher: "receipt",
      prefillCustomerId: undefined,
      amount: undefined,
    });
  });
});
