import { describe, expect, it, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import {
  ANIMATED_LIST_MAX,
  ListSkeleton,
  MotionProvider,
  RowItem,
  RowList,
} from "./index";
import { REDUCE_MOTION_STORAGE_KEY } from "../../lib/motion";

function Rows({ count, ids }: { count: number; ids?: number[] }) {
  const keys = ids ?? Array.from({ length: count }, (_, i) => i);
  return (
    <MotionProvider>
      <ul aria-label="rows">
        <RowList count={keys.length}>
          {keys.map((id, index) => (
            <RowItem key={id} index={index} count={keys.length}>
              Row {id}
            </RowItem>
          ))}
        </RowList>
      </ul>
    </MotionProvider>
  );
}

describe("row motion", () => {
  beforeEach(() => localStorage.clear());

  it("renders every row of small and large lists", () => {
    const { unmount } = render(<Rows count={4} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    unmount();
    render(<Rows count={ANIMATED_LIST_MAX + 10} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(ANIMATED_LIST_MAX + 10);
  });

  it("does not mount motion rows for lists above the cap", () => {
    const { container } = render(<Rows count={ANIMATED_LIST_MAX + 1} />);
    const animated = container.querySelectorAll("li[style*='opacity']");
    expect(animated).toHaveLength(0);
  });

  it("mounts motion rows (inline motion styles) only for small lists", () => {
    const { container } = render(<Rows count={3} />);
    expect(container.querySelectorAll("li[style]").length).toBeGreaterThan(0);
  });

  it("keeps rows when the same data re-renders", () => {
    const { rerender } = render(<Rows count={0} ids={[1, 2]} />);
    const before = screen.getAllByRole("listitem")[0];
    rerender(<Rows count={0} ids={[1, 2]} />);
    expect(screen.getAllByRole("listitem")[0]).toBe(before);
  });

  it("renders table rows and has no a11y violations under reduced motion", async () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { container } = render(
      <MotionProvider>
        <table>
          <caption>t</caption>
          <tbody>
            <RowList count={2}>
              <RowItem as="tr" index={0} count={2}>
                <td>a</td>
              </RowItem>
              <RowItem as="tr" index={1} count={2}>
                <td>b</td>
              </RowItem>
            </RowList>
          </tbody>
        </table>
        <ListSkeleton rows={2} />
      </MotionProvider>,
    );
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(await axe(container)).toHaveNoViolations();
  });
});
