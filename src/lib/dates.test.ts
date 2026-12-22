import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { formatSystemDate, toDateOnly, type SystemTimezone } from "@/lib/dates";

const settings: SystemTimezone = {
  id: 1,
  timezone: "Asia/Aden",
  auto_detect: false,
  date_format: "YYYY-MM-DD",
  time_format: "HH:mm",
  use_24h_format: true,
  created_at: "",
  updated_at: "",
};

describe("system timezone settings", () => {
  it("uses the chosen zone for both halves of the timestamp when midnight rolls over", () => {
    const time = "2026-12-21T22:30:00Z";
    expect(formatSystemDate(time, settings)).toBe("2026-12-22 01:30");
    expect(toDateOnly(time, settings)).toBe("2026-12-22");
    expect(formatSystemDate(time, { ...settings, timezone: "UTC" })).toBe("2026-12-21 22:30");
  });

  it("applies the selected calendar and 12-hour time formats together", () => {
    expect(
      formatSystemDate("2026-12-21T11:30:00Z", {
        ...settings,
        date_format: "MM/DD/YYYY",
        use_24h_format: false,
        time_format: "hh:mm A",
      }),
    ).toBe("12/21/2026 02:30 م");
  });
});
