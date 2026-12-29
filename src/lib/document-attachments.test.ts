import { describe, expect, it } from "vitest";
import { buildAttachmentPath, ENTITY_TYPE_LABELS } from "./document-attachments";

describe("document-attachments helpers", () => {
  it("builds safe deterministic storage paths scoped by user and entity", () => {
    expect(
      buildAttachmentPath("user-1", "sales_invoice", "inv/123 45", "att-9", "image/jpeg"),
    ).toBe("user-1/sales_invoice/inv_123_45/att-9.jpg");
    expect(buildAttachmentPath("u2", "voucher", "v-1", "a-1", "image/png")).toBe(
      "u2/voucher/v-1/a-1.png",
    );
  });

  it("provides Arabic labels for all supported document entity types", () => {
    expect(ENTITY_TYPE_LABELS.sales_invoice).toBe("فاتورة مبيعات");
    expect(ENTITY_TYPE_LABELS.purchase_invoice).toBe("فاتورة مشتريات");
    expect(ENTITY_TYPE_LABELS.voucher).toBe("سند قبض / صرف");
    expect(ENTITY_TYPE_LABELS.expense).toBe("مصروف");
    expect(ENTITY_TYPE_LABELS.journal_entry).toBe("قيد محاسبي");
  });
});
