import { describe, expect, it, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import {
  AnimatedNumber,
  AnimatedProgress,
  MotionProvider,
  PageTransition,
  Skeleton,
  StaggerItem,
  StaggerList,
  useMotionPreference,
} from "./index";
import { REDUCE_MOTION_STORAGE_KEY } from "../../lib/motion";

function Toggle() {
  const { reduceMotion, setReduceMotion } = useMotionPreference();
  return (
    <button onClick={() => setReduceMotion(!reduceMotion)}>
      {reduceMotion ? "reduced" : "full"}
    </button>
  );
}

describe("motion layer", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-reduce-motion");
  });

  it("persists the reduce-animations preference and flags the document", async () => {
    render(
      <MotionProvider>
        <Toggle />
      </MotionProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "full" }));
    expect(screen.getByRole("button", { name: "reduced" })).toBeInTheDocument();
    expect(localStorage.getItem(REDUCE_MOTION_STORAGE_KEY)).toBe("1");
    expect(document.documentElement).toHaveAttribute("data-reduce-motion");
  });

  it("restores the stored preference on mount", () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    render(
      <MotionProvider>
        <Toggle />
      </MotionProvider>,
    );
    expect(screen.getByRole("button", { name: "reduced" })).toBeInTheDocument();
  });

  it("renders the final number immediately when motion is reduced", () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    render(
      <MotionProvider>
        <AnimatedNumber value={42} />
      </MotionProvider>,
    );
    expect(screen.getByText("42")).toBeInTheDocument();
  });

  it("renders children of transitions and staggered lists", () => {
    render(
      <MotionProvider>
        <PageTransition routeKey="/a">
          <StaggerList>
            <StaggerItem>one</StaggerItem>
            <StaggerItem>two</StaggerItem>
          </StaggerList>
        </PageTransition>
      </MotionProvider>,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("exposes progress semantics and has no a11y violations", async () => {
    const { container } = render(
      <MotionProvider>
        <AnimatedProgress value={0.5} label="Progress" />
        <Skeleton className="h-4 w-10" />
      </MotionProvider>,
    );
    expect(
      screen.getByRole("progressbar", { name: "Progress" }),
    ).toHaveAttribute("aria-valuenow", "50");
    expect(await axe(container)).toHaveNoViolations();
  });
});
