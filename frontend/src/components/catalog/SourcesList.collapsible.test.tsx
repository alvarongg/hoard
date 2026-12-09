import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it } from "vitest";
import { SourcesList } from "./SourcesList";

expect.extend(toHaveNoViolations);

const SOURCES = [{ name: "Wikidata", url: null, kind: "data" }];

describe("SourcesList collapsible", () => {
  it("is closed by default and keeps the title as summary", () => {
    const { container } = render(<SourcesList title="Sources" sources={SOURCES} collapsible />);
    const details = container.querySelector("details");
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    expect(screen.getByText("Sources")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<SourcesList title="Sources" sources={SOURCES} collapsible />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
