import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("../components/consumables/ConsumablesTab", () => ({
  ConsumablesTab: () => <p>consumables-content</p>,
}));
vi.mock("../components/accessories/ProtectionTab", () => ({
  ProtectionTab: () => <p>protection-content</p>,
}));

import { AccessoriesPage } from "./AccessoriesPage";

describe("AccessoriesPage", () => {
  it("opens on the consumables tab and keeps the protection accessories in the second tab", async () => {
    render(<AccessoriesPage />);
    expect(screen.getByRole("tab", { name: "consumables.tabs.consumables" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("consumables-content")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "consumables.tabs.protection" }));
    expect(screen.getByText("protection-content")).toBeInTheDocument();
  });

  it("moves between tabs with the arrow keys", async () => {
    render(<AccessoriesPage />);
    screen.getByRole("tab", { name: "consumables.tabs.consumables" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "consumables.tabs.protection" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "consumables.tabs.consumables" })).toHaveAttribute("aria-selected", "true");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AccessoriesPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
