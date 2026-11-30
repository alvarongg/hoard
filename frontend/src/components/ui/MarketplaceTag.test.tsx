import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { MarketplaceLink, MarketplaceTag } from "./MarketplaceTag";

expect.extend(toHaveNoViolations);

describe("MarketplaceTag", () => {
  it("shows the shop name with its colors", () => {
    render(<MarketplaceTag url="https://www.ebay.com/itm/1" />);
    const tag = screen.getByText("eBay").closest("[data-marketplace]") as HTMLElement;
    expect(tag).toHaveAttribute("data-marketplace", "ebay");
    expect(tag.style.backgroundColor).toBe("rgb(229, 50, 56)");
  });

  it("renders the link safely next to the tag and passes axe", async () => {
    const { container } = render(
      <MarketplaceLink url="https://zenmarket.jp/x">ver oferta</MarketplaceLink>,
    );
    const link = screen.getByRole("link", { name: "ver oferta" });
    expect(link).toHaveAttribute("href", "https://zenmarket.jp/x");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("ZenMarket")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
