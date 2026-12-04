import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { NotFoundPage } from "./NotFoundPage";
import { RouteErrorPage } from "./RouteErrorPage";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe("NotFoundPage", () => {
  it("links to home and search", () => {
    render(<MemoryRouter><NotFoundPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "errors.pageNotFound.title" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "errors.pageNotFound.home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "errors.pageNotFound.search" })).toHaveAttribute("href", "/search");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<MemoryRouter><NotFoundPage /></MemoryRouter>);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("RouteErrorPage", () => {
  it("shows a friendly alert with retry and home", () => {
    render(<RouteErrorPage />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "errors.render.retry" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "errors.render.home" })).toHaveAttribute("href", "/");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<RouteErrorPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
