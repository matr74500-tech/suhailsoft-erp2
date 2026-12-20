import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { branchScoped } from "./branch-scope";

function fixture(branchResponse: () => Response, customerResponse: (url: URL) => Response) {
  const requests: URL[] = [];
  const client = createClient<Database>("https://example.invalid", "test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url);
        return url.pathname.endsWith("/branches") ? branchResponse() : customerResponse(url);
      },
    },
  });
  return { client, requests };
}

const missingBranches = () =>
  Response.json(
    { code: "PGRST205", message: "Could not find the table 'public.branches' in the schema cache" },
    { status: 404 },
  );
const ok = () => Response.json([{ id: "one", name: "عميل" }]);
const enabled = () => Response.json([{ id: "branch" }]);
const missingColumn = () =>
  Response.json(
    { code: "42703", message: "column customers.branch_id does not exist" },
    { status: 400 },
  );

describe("branchScoped", () => {
  it("uses the legacy query when the branches table is absent", async () => {
    const { client, requests } = fixture(missingBranches, ok);
    const result = await branchScoped(
      (apply) => apply(client.from("customers").select("id")),
      client,
    );
    expect(result.data).toEqual([{ id: "one", name: "عميل" }]);
    expect(requests[1]?.searchParams.has("branch_id")).toBe(false);
  });

  it("retries only the query with a missing branch column and retains filtering on other tables", async () => {
    const { client, requests } = fixture(enabled, (url) =>
      url.pathname.endsWith("/customers") && url.searchParams.has("branch_id")
        ? missingColumn()
        : ok(),
    );
    const result = await branchScoped(
      (apply) => apply(client.from("customers").select("id")),
      client,
    );
    expect(result.error).toBeNull();
    expect(requests.slice(1).map((url) => url.searchParams.has("branch_id"))).toEqual([
      true,
      false,
    ]);
    await branchScoped((apply) => apply(client.from("stock").select("product_id")), client);
    expect(requests.at(-1)?.searchParams.get("branch_id")).toMatch(/^eq\./);
  });

  it("does not bypass the filter after access errors and retries detection later", async () => {
    let attempts = 0;
    const { client, requests } = fixture(
      () =>
        ++attempts === 1
          ? Response.json(
              { code: "42501", message: "permission denied for branches" },
              { status: 403 },
            )
          : enabled(),
      ok,
    );
    await expect(
      branchScoped((apply) => apply(client.from("customers").select("id")), client),
    ).rejects.toMatchObject({ code: "42501" });
    expect(requests).toHaveLength(1);
    await branchScoped((apply) => apply(client.from("customers").select("id")), client);
    expect(requests.at(-1)?.searchParams.get("branch_id")).toMatch(/^eq\./);
  });

  it("does not repeat the unfiltered retry if it also fails", async () => {
    let calls = 0;
    const { client } = fixture(enabled, () => {
      calls++;
      return missingColumn();
    });
    const result = await branchScoped(
      (apply) => apply(client.from("customers").select("id")),
      client,
    );
    expect(result.error?.code).toBe("42703");
    expect(calls).toBe(2);
  });

  it("does not retry without a branch filter for a permission error on a scoped query", async () => {
    const { client, requests } = fixture(enabled, () =>
      Response.json({ code: "42501", message: "permission denied for branch_id" }, { status: 403 }),
    );
    const result = await branchScoped(
      (apply) => apply(client.from("customers").select("id")),
      client,
    );
    expect(result.error?.code).toBe("42501");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.searchParams.has("branch_id")).toBe(true);
  });
});
