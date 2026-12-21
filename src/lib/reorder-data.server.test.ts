import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { loadReorderInputs } from "./reorder-data.server";

type FixtureOptions = {
  permissions?: string[];
  failTable?: string;
  failOffset?: number;
  exceedTable?: string;
  failPermissions?: boolean;
  emptyName?: boolean;
};

function fixture(options: FixtureOptions = {}) {
  const requests: URL[] = [];
  const products = [
    {
      id: "p1",
      name: options.emptyName ? "" : "أرز",
      code: "A",
      unit: "حبة",
      reorder_level: 10,
      reorder_qty: 5,
    },
  ];
  const tables: Record<string, unknown[]> = {
    visible_products: products,
    stock: [
      { product_id: "p1", warehouse_id: "w1", quantity: 1 },
      { product_id: "p1", warehouse_id: "w2", quantity: 2 },
      { product_id: "p1", warehouse_id: "w3", quantity: 3 },
    ],
    sales_items: [1, 2, 3, 4, 5].map((id) => ({
      id: String(id),
      product_id: "p1",
      quantity: id,
    })),
    reorder_requests: [1, 2, 3].map((id) => ({
      id: String(id),
      product_id: "p1",
      quantity: id,
    })),
  };
  const fetchMock: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push(url);
    const table = url.pathname.split("/").pop()!;
    if (table === "employee_can") {
      if (options.failPermissions) return Response.json({ message: "denied" }, { status: 500 });
      const body = JSON.parse(String(init?.body)) as { _kind: string; _key: string };
      const enabled = options.permissions ?? ["pages:sales"];
      return Response.json(enabled.includes(`${body._kind}:${body._key}`));
    }
    const rows = tables[table];
    if (!rows && table === "branches")
      return Response.json(
        {
          code: "PGRST205",
          message: "Could not find the table 'public.branches' in the schema cache",
        },
        { status: 404 },
      );
    if (!rows) return Response.json({ message: "unknown table" }, { status: 404 });
    const offset = Number(url.searchParams.get("offset") ?? 0);
    if (table === options.failTable && offset === (options.failOffset ?? 0)) {
      return Response.json({ message: "data unavailable" }, { status: 500 });
    }
    const page = rows.slice(offset, offset + Math.min(2, Number(url.searchParams.get("limit"))));
    const total = table === options.exceedTable ? 20001 : rows.length;
    return Response.json(page, {
      headers: { "Content-Range": `${offset}-${offset + page.length - 1}/${total}` },
    });
  };
  const client = createClient<Database>("https://supabase.invalid", "test", {
    global: { fetch: fetchMock },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { client, requests };
}

describe("reorder data", () => {
  it("reads every capped page with stable keys and combines the authorized data", async () => {
    const { client, requests } = fixture();
    const result = await loadReorderInputs(client, "user", "2026-11-01");
    expect(result.salesLines).toBe(5);
    expect(result.salesAvailable).toBe(true);
    expect(result.rows).toEqual([
      {
        name: "أرز",
        unit: "حبة",
        stock: 6,
        reorderLevel: 10,
        reorderQty: 5,
        sold: 15,
        pendingReorder: 6,
      },
    ]);
    const pages = (table: string) => requests.filter((url) => url.pathname.endsWith("/" + table));
    expect(pages("stock").map((url) => url.searchParams.get("offset"))).toEqual(["0", "2"]);
    expect(pages("stock")[0]?.searchParams.get("order")).toBe("product_id.asc,warehouse_id.asc");
    expect(pages("sales_items").map((url) => url.searchParams.get("offset"))).toEqual([
      "0",
      "2",
      "4",
    ]);
    expect(pages("sales_items")[0]?.searchParams.get("sales_invoices.status")).toBe("eq.posted");
    expect(pages("sales_items")[0]?.searchParams.get("sales_invoices.document_date")).toBe(
      "gte.2026-11-01",
    );
    expect(pages("reorder_requests")[0]?.searchParams.get("order")).toBe("id.asc");
  });

  it("preserves the product code as a fallback for an empty product name", async () => {
    const { client } = fixture({ emptyName: true });
    expect((await loadReorderInputs(client, "user", "2026-11-01")).rows[0]?.name).toBe("A");
  });

  it("stops if sales access cannot be verified", async () => {
    const { client, requests } = fixture({ failPermissions: true });
    await expect(loadReorderInputs(client, "user", "2026-11-01")).rejects.toThrow(
      "تعذّر التحقق من صلاحية قراءة المبيعات",
    );
    expect(requests.some((url) => url.pathname.endsWith("/sales_items"))).toBe(false);
  });

  it("uses report permission with reports.view for sales", async () => {
    const { client } = fixture({ permissions: ["pages:reports", "actions:reports.view"] });
    expect((await loadReorderInputs(client, "user", "2026-11-01")).salesLines).toBe(5);
  });

  it("keeps stock analysis available and identifies unavailable sales", async () => {
    const { client, requests } = fixture({ permissions: ["pages:reports"] });
    const result = await loadReorderInputs(client, "user", "2026-11-01");
    expect(result.salesAvailable).toBe(false);
    expect(result.salesLines).toBe(0);
    expect(result.rows[0]?.stock).toBe(6);
    expect(requests.some((url) => url.pathname.endsWith("/sales_items"))).toBe(false);
  });

  it.each(["stock", "sales_items", "reorder_requests", "visible_products"])(
    "fails the entire analysis if %s cannot be read",
    async (table) => {
      const { client } = fixture({ failTable: table });
      await expect(loadReorderInputs(client, "user", "2026-11-01")).rejects.toBeDefined();
    },
  );

  it("does not accept a partial later page or data above the limit", async () => {
    const failed = fixture({ failTable: "sales_items", failOffset: 2 });
    await expect(loadReorderInputs(failed.client, "user", "2026-11-01")).rejects.toBeDefined();
    const excessive = fixture({ exceedTable: "stock" });
    await expect(loadReorderInputs(excessive.client, "user", "2026-11-01")).rejects.toThrow(
      "تجاوزت البيانات الحد المسموح للتحليل",
    );
  });
});
