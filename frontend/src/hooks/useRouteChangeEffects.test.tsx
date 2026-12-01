import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { useRouteChangeEffects } from "./useRouteChangeEffects";

function Harness({ routeKey }: { routeKey: string }) {
  const ref = useRef<HTMLElement>(null);
  useRouteChangeEffects(routeKey, ref);
  return (
    <main ref={ref} tabIndex={-1}>
      content
    </main>
  );
}

describe("useRouteChangeEffects", () => {
  it("does nothing on first render", () => {
    const scrollTo = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => undefined);
    render(<Harness routeKey="/a" />);
    expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockRestore();
  });

  it("scrolls to top and focuses main when the route changes", () => {
    const scrollTo = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => undefined);
    const { rerender } = render(<Harness routeKey="/a" />);
    rerender(<Harness routeKey="/b" />);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0 });
    expect(screen.getByRole("main")).toHaveFocus();
    scrollTo.mockRestore();
  });

  it("does not move focus when the key is unchanged", () => {
    const { rerender } = render(<Harness routeKey="/a" />);
    rerender(<Harness routeKey="/a" />);
    expect(screen.getByRole("main")).not.toHaveFocus();
  });
});
