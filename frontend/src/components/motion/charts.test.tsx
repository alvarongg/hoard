import { describe, expect, it, beforeEach } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import type { ReactNode } from "react";
import {
  AnimatedStat,
  CHART_ANIMATION_MS,
  ChartReveal,
  ChartSkeleton,
  DrawLine,
  MotionProvider,
  RevealArea,
  TrendValue,
  useRechartsMotion,
} from "./index";
import { REDUCE_MOTION_STORAGE_KEY } from "../../lib/motion";

function wrapper({ children }: { children: ReactNode }) {
  return <MotionProvider>{children}</MotionProvider>;
}

describe("chart motion", () => {
  beforeEach(() => localStorage.clear());

  it("enables Recharts animation with the motion tokens and a per-series stagger", () => {
    const first = renderHook(() => useRechartsMotion(0), { wrapper }).result.current;
    const second = renderHook(() => useRechartsMotion(1), { wrapper }).result.current;
    expect(first.isAnimationActive).toBe(true);
    expect(first.animationDuration).toBe(CHART_ANIMATION_MS);
    expect(second.animationBegin).toBeGreaterThan(first.animationBegin);
  });

  it("disables Recharts animation when the user reduces motion", () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { result } = renderHook(() => useRechartsMotion(), { wrapper });
    expect(result.current.isAnimationActive).toBe(false);
  });

  it("draws lines and areas already complete under reduced motion", () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { container } = render(
      <MotionProvider>
        <svg>
          <DrawLine d="M0 0L10 10" stroke="red" />
          <RevealArea d="M0 0L10 10Z" fill="blue" fillOpacity={0.2} />
        </svg>
      </MotionProvider>,
    );
    const paths = container.querySelectorAll("path");
    expect(paths).toHaveLength(2);
    expect(paths[0]?.getAttribute("d")).toBe("M0 0L10 10");
  });

  it("shows a signed counter with an arrow that follows the sign", async () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { rerender } = render(
      <MotionProvider>
        <TrendValue value={5} format={(n) => `${n}%`} />
      </MotionProvider>,
    );
    expect(screen.getByText("5%")).toBeInTheDocument();
    expect(screen.getByText("▲")).toBeInTheDocument();
    rerender(
      <MotionProvider>
        <TrendValue value={-2} format={(n) => `${n}%`} />
      </MotionProvider>,
    );
    expect(await screen.findByText("-2%")).toBeInTheDocument();
    expect(screen.getByText("▼")).toBeInTheDocument();
    rerender(
      <MotionProvider>
        <TrendValue value={0} format={(n) => `${n}%`} />
      </MotionProvider>,
    );
    // Flat values render no glyph (a lone dash read as a negative zero).
    expect(await screen.findByText("0%")).toBeInTheDocument();
    expect(screen.queryByText("-")).not.toBeInTheDocument();
    expect(screen.queryByText("▲")).not.toBeInTheDocument();
    expect(screen.queryByText("▼")).not.toBeInTheDocument();
  });

  it("keeps the final text for assistive technology while the counter runs", async () => {
    const { container } = render(
      <MotionProvider>
        <AnimatedStat text="1,200" value={1200} />
        <ChartReveal>
          <p>chart</p>
        </ChartReveal>
        <ChartSkeleton />
      </MotionProvider>,
    );
    expect(screen.getByText("1,200")).toHaveClass("sr-only");
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
