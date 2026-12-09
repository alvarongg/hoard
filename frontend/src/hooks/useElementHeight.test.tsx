import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useElementHeight } from "./useElementHeight";

function Probe() {
  const [ref, height] = useElementHeight<HTMLDivElement>();
  return (
    <div>
      <div ref={ref}>bar</div>
      <output aria-label="height">{height}</output>
    </div>
  );
}

describe("useElementHeight", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reports the measured height of the element", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 64 } as DOMRect);
    render(<Probe />);
    expect(screen.getByLabelText("height")).toHaveTextContent("64");
  });

  it("starts at 0 when the element has no size", () => {
    render(<Probe />);
    expect(screen.getByLabelText("height")).toHaveTextContent("0");
  });
});
