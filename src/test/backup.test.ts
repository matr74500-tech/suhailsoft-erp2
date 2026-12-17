import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  writes: [] as Array<{ table: string; rows: unknown[]; options: unknown }>,
  failTable: "",
  productRanges: [] as number[],
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      upsert: async (rows: unknown[], options: unknown) => {
        api.writes.push({ table, rows, options });
        return { error: api.failTable === table ? { message: "write failed" } : null };
      },
      select: () => {
        const query = {
          order: () => query,
          range: async (start: number) => {
            if (table !== "stock") return { data: [], error: null, count: 0 };
            return {
              data: [{ product_id: "product", warehouse_id: start === 0 ? "first" : "second" }],
              count: 2,
              error: null,
            };
          },
        };
        return query;
      },
    }),
    rpc: () => {
      const query = {
        order: () => query,
        range: async (from: number) => {
          api.productRanges.push(from);
          return {
            data: from === 0 ? [{ id: "first" }, { id: "second" }] : [{ id: "last" }],
            error: null,
            count: 3,
          };
        },
      };
      return query;
    },
  },
}));

import { collect, executeRestore, readBackupFile } from "@/lib/backup";

const file = (contents: string) => ({ text: async () => contents }) as File;
beforeEach(() => {
  api.writes.length = 0;
  api.failTable = "";
  api.productRanges.length = 0;
});

describe("backup and restore", () => {
  it("collects all permission-filtered products across pages", async () => {
    const backup = await collect();
    expect(api.productRanges).toEqual([0, 2]);
    expect(backup.tables["products"]).toHaveLength(3);
    expect(backup.row_counts["products"]).toBe(3);
    expect(backup.tables["stock"]).toEqual([
      { product_id: "product", warehouse_id: "first" },
      { product_id: "product", warehouse_id: "second" },
    ]);
  });

  it("rejects malformed, foreign and future files before restore", async () => {
    expect(await readBackupFile(file("{"))).toContain("JSON");
    expect(await readBackupFile(file(JSON.stringify({ app: "other", tables: {} })))).toContain(
      "أخرى",
    );
    expect(await readBackupFile(file(JSON.stringify({ version: 99, tables: {} })))).toContain(
      "أحدث",
    );
    expect(
      await readBackupFile(file(JSON.stringify({ tables: { products: [{ id: "ok" }, null] } }))),
    ).toContain("سجل غير صالح");
  });

  it("rejects a truncated backup and never reports an empty restore as successful", async () => {
    const tables = { products: [{ id: "one" }] };
    expect(
      await readBackupFile(file(JSON.stringify({ tables, row_counts: { products: 2 } }))),
    ).toContain("عدد السجلات");
    expect((await executeRestore({ tables }, new Set())).ok).toBe(false);
    expect(api.writes).toEqual([]);
  });

  it("restores parent rows first, preserves existing rows and skips unallowed tables", async () => {
    const result = await executeRestore(
      {
        tables: {
          sales_items: [{ id: "line" }],
          sales_invoices: [{ id: "invoice" }],
          products: [{ id: "product" }],
          secret: [{ id: "x" }],
        },
      },
      new Set(["sales_items", "sales_invoices", "products"]),
    );
    expect(result.ok).toBe(true);
    expect(api.writes.map((write) => write.table)).toEqual([
      "sales_invoices",
      "products",
      "sales_items",
    ]);
    expect(api.writes[0]?.options).toEqual({ onConflict: "id", ignoreDuplicates: true });
    expect(result.message).toContain("جدول غير مسموح");
  });

  it("reports partial processing when a later table fails", async () => {
    api.failTable = "sales_items";
    const result = await executeRestore(
      { tables: { sales_invoices: [{ id: "invoice" }], sales_items: [{ id: "line" }] } },
      new Set(["sales_invoices", "sales_items"]),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain("قد تكون الاستعادة جزئية");
    expect(api.writes).toHaveLength(2);
  });

  it("uses the actual primary keys for tables without an id column", async () => {
    const keys = {
      currencies: "code",
      employee_permissions: "user_id",
      stock: "product_id,warehouse_id",
      stock_minimums: "product_id,warehouse_id",
      product_suppliers: "product_id,supplier_id",
      daily_cash_closings: "business_date,currency_code",
    };
    const tables = Object.fromEntries(Object.keys(keys).map((name) => [name, [{}]]));
    const result = await executeRestore({ tables }, new Set(Object.keys(keys)));
    expect(result.ok).toBe(true);
    for (const write of api.writes) {
      expect(write.options).toEqual({
        onConflict: keys[write.table as keyof typeof keys],
        ignoreDuplicates: true,
      });
    }
  });
});
