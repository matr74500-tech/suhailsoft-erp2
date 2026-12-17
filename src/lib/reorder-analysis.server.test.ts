import { expect, it, vi } from "vitest";
import { analyzeReorderData } from "./reorder-analysis.server";

const gateway = vi.hoisted(() => ({ streamResponse: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", () => ({
  streamResponse: gateway.streamResponse,
  GatewayError: class extends Error {},
}));

it("identifies missing sales permission in model input and response", async () => {
  gateway.streamResponse.mockResolvedValue(
    (async function* () {
      yield {
        type: "response.output_text.delta",
        delta: JSON.stringify({ summary: "المبيعات غير متاحة", answer: "", suggestions: [] }),
      };
    })(),
  );
  const result = await analyzeReorderData({
    rows: [
      {
        name: "أرز",
        unit: "حبة",
        stock: 2,
        reorderLevel: 5,
        reorderQty: 0,
        sold: 0,
        pendingReorder: 0,
      },
    ],
    days: 30,
    salesLines: 0,
    salesAvailable: false,
    manualData: "",
    question: "",
  });
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.salesAvailable).toBe(false);
  const request = gateway.streamResponse.mock.calls.at(-1)?.[0];
  expect(request.input).toContain('sales_available="false"');
  expect(request.instructions).toContain("لا تعتبر sold صفرًا فعليًا");
});
