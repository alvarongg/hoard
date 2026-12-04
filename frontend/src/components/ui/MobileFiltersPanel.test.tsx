import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { MobileFiltersPanel } from "./MobileFiltersPanel";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, o?: { count?: number }) => `${key}:${o?.count ?? ""}` }),
}));

describe("MobileFiltersPanel", () => {
  it("starts collapsed on small screens and toggles with the button", async () => {
    render(<MobileFiltersPanel count={2}><p>facets</p></MobileFiltersPanel>);
    const toggle = screen.getByRole("button", { name: "ui.filtersToggle:2" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel.className).toContain("max-lg:hidden");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel.className).not.toContain("max-lg:hidden");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<MobileFiltersPanel count={0}><p>facets</p></MobileFiltersPanel>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
