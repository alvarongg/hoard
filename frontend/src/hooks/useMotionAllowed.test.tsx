import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { MotionProvider } from "../components/motion";
import { MetricCard } from "../components/stats/MetricCard";
import { REDUCE_MOTION_STORAGE_KEY } from "../lib/motion";
import { useMotionAllowed } from "./useMotionAllowed";

function Probe() {
  return <p>{useMotionAllowed() ? "allowed" : "reduced"}</p>;
}

describe("useMotionAllowed", () => {
  beforeEach(() => localStorage.clear());

  it("allows motion by default", () => {
    render(
      <MotionProvider>
        <Probe />
      </MotionProvider>,
    );
    expect(screen.getByText("allowed")).toBeInTheDocument();
  });

  it("reports reduced when the app toggle is on", () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    render(
      <MotionProvider>
        <Probe />
      </MotionProvider>,
    );
    expect(screen.getByText("reduced")).toBeInTheDocument();
  });

  it("keeps MetricCard content accessible under reduced motion", async () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { container } = render(
      <MotionProvider>
        <MetricCard label="Cost" value="10 USD" />
      </MotionProvider>,
    );
    expect(screen.getByText("10 USD")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
