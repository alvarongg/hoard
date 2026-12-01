import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { CollectionItem } from "../../types/item";
import { ItemBadges } from "./ItemBadges";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const names: Record<string, string> = {
        "parts.names.cartridge": "Cartucho",
        "parts.names.box": "Caja",
        "parts.only": `Solo ${String(opts?.part)}`,
        "parts.incomplete": "Incompleto",
        "parts.toImprove": "A mejorar",
        "parts.summary.loose": "Suelto",
        "parts.summary.cib": "CIB",
      };
      return names[key] ?? (opts?.defaultValue as string | undefined) ?? key;
    },
    i18n: { language: "es" },
  }),
}));

const base = {
  id: "i1",
  authenticity: "original",
  isAuthentic: true,
  toComplete: false,
  toImprove: false,
} as unknown as CollectionItem;

describe("ItemBadges", () => {
  it("shows no goal badge when the flags are off, even if parts are missing", () => {
    render(<ItemBadges item={{ ...base, partsSummary: { code: "loose", held: ["cartridge"], missing: ["box"] } }} />);
    expect(screen.getByText("Suelto")).toBeInTheDocument();
    expect(screen.queryByTestId("badge-incomplete")).not.toBeInTheDocument();
    expect(screen.queryByTestId("badge-improve")).not.toBeInTheDocument();
  });

  it("shows 'Incompleto' with what is held only when to_complete is on", () => {
    render(
      <ItemBadges
        item={{ ...base, toComplete: true, partsSummary: { code: "loose", held: ["cartridge"], missing: ["box"] } }}
      />,
    );
    expect(screen.getByTestId("badge-incomplete")).toHaveTextContent("Incompleto · Solo cartucho");
  });

  it("lists both badges together with the parts to improve", () => {
    render(
      <ItemBadges
        item={{
          ...base,
          toComplete: true,
          toImprove: true,
          improveParts: [{ key: "box", targetCondition: null }],
          partsSummary: { code: "loose", held: ["cartridge"], missing: ["box"] },
        }}
      />,
    );
    expect(screen.getByTestId("badge-incomplete")).toBeInTheDocument();
    expect(screen.getByTestId("badge-improve")).toHaveTextContent("A mejorar · Caja");
  });

  it("flags non original copies and wishlist origin", () => {
    render(<ItemBadges item={{ ...base, authenticity: "repro", isAuthentic: false, fromWishlist: true }} />);
    expect(screen.getByText("parts.authenticity.repro")).toBeInTheDocument();
    expect(screen.getByText("parts.fromWishlist")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <ItemBadges item={{ ...base, toComplete: true, toImprove: true, partsSummary: { code: "cib", held: ["cartridge", "box"], missing: [] } }} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
