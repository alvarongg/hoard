import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { Sighting } from "../../types/wishlist";
import { SightingForm } from "./SightingForm";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) => (opts ? `${key}:${opts.value}` : key),
    i18n: { language: "en" },
  }),
}));
vi.mock("../../hooks/useFx", () => ({
  useFx: () => ({ settings: { baseCurrency: "USD" } }),
}));

describe("SightingForm", () => {
  it("renders currency, condition and contact method as dropdowns", async () => {
    render(<SightingForm onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText("wishlist.sightings.form.currency").tagName).toBe("SELECT");
    expect(screen.getByLabelText("wishlist.sightings.form.condition").tagName).toBe("SELECT");
    await userEvent.selectOptions(screen.getByLabelText("wishlist.sightings.form.contacted"), "true");
    expect(screen.getByLabelText("wishlist.sightings.form.contactMethod").tagName).toBe("SELECT");
  });

  it("submits the selected currency, condition and contact method", async () => {
    const onSubmit = vi.fn();
    render(<SightingForm onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/wishlist.sightings.form.price/), "42");
    await userEvent.selectOptions(screen.getByLabelText("wishlist.sightings.form.currency"), "EUR");
    await userEvent.selectOptions(screen.getByLabelText("wishlist.sightings.form.condition"), "near_mint");
    await userEvent.selectOptions(screen.getByLabelText("wishlist.sightings.form.contacted"), "true");
    await userEvent.selectOptions(screen.getByLabelText("wishlist.sightings.form.contactMethod"), "in_person");
    await userEvent.click(screen.getByRole("button", { name: "common.create" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        price: 42, currency: "EUR", condition: "near_mint", contactMethod: "in_person",
      }),
    );
  });

  it("shows a legacy stored condition as its item-enum equivalent", () => {
    const sighting = { price: 10, currency: "USD", condition: "like_new", isAvailable: true } as Sighting;
    render(<SightingForm sighting={sighting} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText("wishlist.sightings.form.condition")).toHaveValue("mint");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<SightingForm onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
