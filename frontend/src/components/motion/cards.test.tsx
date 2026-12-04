import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { Badge } from "../ui/Badge";
import {
  ANIMATED_LIST_MAX,
  CardGrid,
  CardGridSkeleton,
  CardItem,
  MotionProvider,
  PopOnChange,
  shouldAnimateList,
} from "./index";
import { REDUCE_MOTION_STORAGE_KEY } from "../../lib/motion";

function List({ count }: { count: number }) {
  return (
    <MotionProvider>
      <ul aria-label="cards">
        <CardGrid count={count}>
          {Array.from({ length: count }, (_, index) => (
            <CardItem as="li" key={index} index={index} count={count}>
              Card {index}
            </CardItem>
          ))}
        </CardGrid>
      </ul>
      <PopOnChange trigger={count}>{count}</PopOnChange>
    </MotionProvider>
  );
}

describe("card motion", () => {
  it("animates only lists up to the cap", () => {
    expect(shouldAnimateList(0)).toBe(false);
    expect(shouldAnimateList(ANIMATED_LIST_MAX)).toBe(true);
    expect(shouldAnimateList(ANIMATED_LIST_MAX + 1)).toBe(false);
  });

  it("renders every card for small and large lists", () => {
    const { unmount } = render(<List count={3} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    unmount();
    render(<List count={ANIMATED_LIST_MAX + 5} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(ANIMATED_LIST_MAX + 5);
  });

  it("has no a11y violations under reduced motion", async () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { container } = render(<List count={4} />);
    expect(await axe(container)).toHaveNoViolations();
    localStorage.clear();
  });

  it("announces the skeleton as loading", () => {
    render(<CardGridSkeleton cards={3} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("renders the badge with and without pop", () => {
    render(
      <>
        <Badge label="Plain" tone="neutral" />
        <Badge label="Popped" tone="success" pop />
      </>,
    );
    expect(screen.getByText("Plain")).toBeInTheDocument();
    expect(screen.getByText("Popped")).toBeInTheDocument();
  });
});
