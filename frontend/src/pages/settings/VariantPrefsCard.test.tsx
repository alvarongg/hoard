import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VariantPrefsCard } from "./VariantPrefsCard";
import { readVariantPrefs } from "../../lib/variantPrefs";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe("VariantPrefsCard", () => {
  beforeEach(() => localStorage.clear());

  it("is ON by default and can be turned off", async () => {
    render(<VariantPrefsCard />);
    const box = screen.getByRole("checkbox", { name: "settings.variants.group" });
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(box).not.toBeChecked();
    expect(readVariantPrefs().group).toBe(false);
    expect(screen.getByLabelText("settings.variants.region")).toBeDisabled();
  });

  it("stores the preferred region", async () => {
    render(<VariantPrefsCard />);
    await userEvent.type(screen.getByLabelText("settings.variants.region"), "JP");
    expect(readVariantPrefs().preferRegion).toBe("JP");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<VariantPrefsCard />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
