import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { ExpiryBadge, ReusableBadge } from "./ExpiryBadge";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

describe("ExpiryBadge", () => {
  it("renders nothing without an expiry date", () => {
    const { container } = render(<ExpiryBadge consumable={{ expiryStatus: "none", expiresOn: null, daysToExpiry: null }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["expired", "consumables.expiry.expired"],
    ["soon", "consumables.expiry.soon"],
    ["ok", "consumables.expiry.ok"],
  ] as const)("shows a text label for %s", (status, text) => {
    render(<ExpiryBadge consumable={{ expiryStatus: status, expiresOn: "2026-12-10", daysToExpiry: 7 }} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <>
        <ExpiryBadge consumable={{ expiryStatus: "expired", expiresOn: "2026-12-01", daysToExpiry: -2 }} />
        <ReusableBadge consumable={{ consumesOnUse: false }} />
      </>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("ReusableBadge", () => {
  it("is shown only for reusable items", () => {
    const { rerender } = render(<ReusableBadge consumable={{ consumesOnUse: false }} />);
    expect(screen.getByText("consumables.reusableBadge")).toBeInTheDocument();
    rerender(<ReusableBadge consumable={{ consumesOnUse: true }} />);
    expect(screen.queryByText("consumables.reusableBadge")).not.toBeInTheDocument();
  });
});
