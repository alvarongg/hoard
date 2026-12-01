import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { LabelSheet } from "./LabelSheet";
import type { Label } from "../../types/location";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) =>
      opts?.title ? `${key}:${opts.title}` : key,
  }),
}));

const labels: Label[] = [
  { kind: "location", id: "1", title: "Caja 1", subtitle: "Casa", url: "http://x/l/1", svg: "<svg></svg>" },
  { kind: "item", id: "2", title: "Zelda", subtitle: null, url: "http://x/i/2", svg: "<svg></svg>" },
];

describe("LabelSheet", () => {
  it("renders one labelled QR per label", () => {
    render(<LabelSheet labels={labels} size="medium" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("img", { name: "labels.qrFor:Caja 1" })).toBeInTheDocument();
    expect(screen.getByText("Casa")).toBeInTheDocument();
  });

  it("applies the chosen size to the cells", () => {
    render(<LabelSheet labels={labels} size="large" />);
    expect(screen.getAllByRole("listitem")[0]).toHaveStyle({ width: "95mm" });
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<LabelSheet labels={labels} size="small" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
