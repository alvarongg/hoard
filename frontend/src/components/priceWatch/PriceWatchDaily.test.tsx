import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { PriceWatchDaily } from "./PriceWatchDaily";
import type { PriceDailyEntry } from "../../types/priceWatch";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const entry = (day: string, status: PriceDailyEntry["status"], price: number | null): PriceDailyEntry => ({
  day, status, price, currency: price ? "USD" : null, priceUsd: price, priceArs: null,
  inStock: null, readsCount: price ? 1 : 0, lastReadAt: null, error: null,
});

describe("PriceWatchDaily", () => {
  it("renders nothing without entries", () => {
    const { container } = render(<PriceWatchDaily entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists newest first, with unchanged and no-reading days and no invented price", async () => {
    const { container } = render(
      <PriceWatchDaily entries={[entry("2026-11-01", "first", 10), entry("2026-11-02", "unchanged", 10), entry("2026-11-03", "no_reading", null)]} />,
    );
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("2026-11-03");
    expect(rows[0]).toHaveTextContent("—");
    expect(rows[0]).toHaveTextContent("priceWatch.daily.statuses.no_reading");
    expect(rows[1]).toHaveTextContent("priceWatch.daily.statuses.unchanged");
    expect(await axe(container)).toHaveNoViolations();
  });
});
