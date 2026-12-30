import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

import { OptionalFeaturesPanel } from "@/components/settings/OptionalFeaturesPanel";
import { loadOptionalFeatures } from "@/lib/optional-features";

describe("OptionalFeaturesPanel", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defaults all 6 features to disabled and persists toggles per user", () => {
    render(<OptionalFeaturesPanel userId="u-test" />);
    expect(screen.getByText(/0 من 6 مفعّلة/)).toBeInTheDocument();

    const balancerSwitch = screen.getByRole("switch", {
      name: "موازن التحويل الذكي بين المخازن",
    });
    expect(balancerSwitch).toHaveAttribute("aria-checked", "false");

    fireEvent.click(balancerSwitch);
    expect(balancerSwitch).toHaveAttribute("aria-checked", "true");
    expect(loadOptionalFeatures("u-test").smartTransferBalancer).toBe(true);
    expect(loadOptionalFeatures("u-test").purchasePriceAlerts).toBe(false);
    expect(screen.getByText(/1 من 6 مفعّلة/)).toBeInTheDocument();
  });

  it("shows quick WhatsApp template editor only when enabled and supports enable/disable all", () => {
    render(<OptionalFeaturesPanel userId="u-test" />);
    expect(
      screen.queryByRole("region", { name: "تخصيص قوالب رسائل واتساب السريعة" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "تفعيل الكل" }));
    expect(screen.getByText(/6 من 6 مفعّلة/)).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "تخصيص قوالب رسائل واتساب السريعة" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "إيقاف الكل" }));
    expect(screen.getByText(/0 من 6 مفعّلة/)).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "تخصيص قوالب رسائل واتساب السريعة" }),
    ).not.toBeInTheDocument();
  });
});
