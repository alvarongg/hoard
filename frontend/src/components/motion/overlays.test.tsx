import { describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { axe } from "jest-axe";
import {
  MenuItem,
  MenuList,
  MotionProvider,
  PopoverPanel,
  TooltipSurface,
} from "./index";
import { REDUCE_MOTION_STORAGE_KEY } from "../../lib/motion";

function Menu({ open }: { open: boolean }) {
  return (
    <MotionProvider>
      <PopoverPanel open={open} role="region" aria-label="Panel">
        <MenuList>
          <MenuItem index={0}>One</MenuItem>
          <MenuItem index={20}>Late</MenuItem>
        </MenuList>
      </PopoverPanel>
      <TooltipSurface role="tooltip">Hint</TooltipSurface>
    </MotionProvider>
  );
}

describe("overlay motion", () => {
  it("renders the panel only while open and removes it after closing", async () => {
    const { rerender } = render(<Menu open />);
    expect(screen.getByRole("region", { name: "Panel" })).toBeInTheDocument();
    rerender(<Menu open={false} />);
    await waitFor(() =>
      expect(screen.queryByRole("region")).not.toBeInTheDocument(),
    );
  });

  it("keeps content visible and accessible under reduced motion", async () => {
    localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "1");
    const { container } = render(<Menu open />);
    expect(screen.getByText("One")).toBeInTheDocument();
    expect(screen.getByText("Late")).toBeInTheDocument();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Hint");
    expect(await axe(container)).toHaveNoViolations();
    localStorage.clear();
  });
});
