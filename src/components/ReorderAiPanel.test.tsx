import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ReorderAiPanel } from "./ReorderAiPanel";

const fixture = vi.hoisted(() => ({ analyze: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => fixture.analyze }));
vi.mock("@/lib/reorder-analysis.functions", () => ({ analyzeReorders: {} }));

it.each([
  [false, "المبيعات غير متاحة بسبب صلاحيات الحساب"],
  [true, "لا توجد مبيعات مرحّلة في الفترة"],
])(
  "explains why the analysis contains zero sales (permission: %s)",
  async (salesAvailable, note) => {
    fixture.analyze.mockResolvedValue({
      ok: true,
      summary: "تحليل المخزون",
      answer: "",
      suggestions: [],
      itemsAnalyzed: 1,
      salesLines: 0,
      salesAvailable,
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <ReorderAiPanel />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "حلّل واقترح التوريد" }));
    expect(await screen.findByTestId("reorder-ai-result")).toHaveTextContent(note);
  },
);
