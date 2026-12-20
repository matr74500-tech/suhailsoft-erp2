import { describe, expect, it } from "vitest";
import { isMissingBranchesTable, requestErrorMessage } from "./request-error";

describe("request errors", () => {
  it("extracts error messages without printing object placeholders", () => {
    expect(requestErrorMessage({ message: "permission denied", code: "42501" })).toBe(
      "permission denied",
    );
    expect(requestErrorMessage(new Error("offline"))).toBe("offline");
    expect(requestErrorMessage("timeout")).toBe("timeout");
    expect(requestErrorMessage({})).toContain("يرجى المحاولة");
  });
  it("recognizes only a missing branches relation", () => {
    expect(
      isMissingBranchesTable({
        code: "PGRST205",
        message: "Could not find the table 'public.branches' in the schema cache",
      }),
    ).toBe(true);
    expect(
      isMissingBranchesTable({
        code: "42P01",
        message: 'relation "public.branches" does not exist',
      }),
    ).toBe(true);
    expect(
      isMissingBranchesTable({ code: "42501", message: "permission denied for table branches" }),
    ).toBe(false);
    expect(
      isMissingBranchesTable({
        code: "PGRST205",
        message: "Could not find the table 'public.customers' in the schema cache",
      }),
    ).toBe(false);
  });
});
