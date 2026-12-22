import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assistant", () => ({}));

import {
  answerAssistantQuestion,
  assistantSuggestions,
  type ChatAccess,
} from "@/lib/assistant-chat";

const admin: ChatAccess = { canPage: () => true, canField: () => true, isAdmin: true };
const stockkeeper: ChatAccess = {
  ...admin,
  isAdmin: false,
  canPage: (page) => page === "settings",
};

describe("assistant settings guides", () => {
  it("links the Arabic time guide to the correct screen and remembers it for navigation", async () => {
    const reply = await answerAssistantQuestion("كيف أضبط توقيت النظام؟", admin);
    expect(reply.destination?.to).toBe("/system_timezone");
    expect((await answerAssistantQuestion("افتح الشاشة", admin, reply.topic)).destination?.to).toBe(
      "/system_timezone",
    );
  });

  it("distinguishes WhatsApp notification templates from the establishment logo", async () => {
    expect((await answerAssistantQuestion("كيف أعدّل إشعارات واتساب؟", admin)).destination?.to).toBe(
      "/settings/whatsapp-notifications",
    );
    expect((await answerAssistantQuestion("كيف أعدّل شعار المنشأة؟", admin)).destination?.to).toBe(
      "/settings_establishment",
    );
  });

  it("respects page and admin restrictions, including on follow-up", async () => {
    expect(assistantSuggestions(stockkeeper, "settings")).toEqual([
      "أين أجد إعدادات النظام؟",
      "كيف أضبط الحد الأدنى للمخزون؟",
    ]);
    expect(
      (await answerAssistantQuestion("كيف أغيّر طرق الدفع؟", stockkeeper)).destination,
    ).toBeUndefined();
    expect(
      (await answerAssistantQuestion("افتح الشاشة", stockkeeper, "accessSettings")).destination,
    ).toBeUndefined();
    expect((await answerAssistantQuestion("كيف أغيّر طرق الدفع؟", admin)).destination?.to).toBe(
      "/settings",
    );
  });
});
