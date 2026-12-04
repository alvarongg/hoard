import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { ItemCover } from "./ItemCover";

describe("ItemCover", () => {
  it("renders a lazy image with the title as alt text", () => {
    render(<ItemCover src="https://img.test/a.png" title="Zelda II" />);
    const img = screen.getByRole("img", { name: "Zelda II" });
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("falls back to a placeholder without a source or when the image fails", () => {
    const { rerender } = render(<ItemCover src={null} title="Sin foto" />);
    expect(screen.getByTestId("item-cover-placeholder")).toBeInTheDocument();
    rerender(<ItemCover src="https://img.test/broken.png" title="Roto" />);
    fireEvent.error(screen.getByRole("img", { name: "Roto" }));
    expect(screen.getByTestId("item-cover-placeholder")).toBeInTheDocument();
  });

  it("shows the same placeholder icon behind a loading image and drops it once loaded", () => {
    render(<ItemCover src="https://img.test/a.png" title="Zelda" kind="videogame" />);
    expect(screen.getByTestId("item-cover-backdrop")).toBeInTheDocument();
    const img = screen.getByRole("img", { name: "Zelda" });
    Object.defineProperty(img, "naturalWidth", { value: 100 });
    fireEvent.load(img);
    expect(screen.queryByTestId("item-cover-backdrop")).not.toBeInTheDocument();
  });

  it("treats an image that loads with zero width as broken", () => {
    render(<ItemCover src="https://img.test/zero.png" title="Cero" />);
    const img = screen.getByRole("img", { name: "Cero" });
    Object.defineProperty(img, "naturalWidth", { value: 0 });
    fireEvent.load(img);
    expect(screen.getByTestId("item-cover-placeholder")).toBeInTheDocument();
  });
});
