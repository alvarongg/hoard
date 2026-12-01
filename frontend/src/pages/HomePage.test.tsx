import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe } from "jest-axe";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { HomePage } from "./HomePage";
import { dashboardApi } from "../services/dashboardApi";
import { dashboardFixture } from "../test/dashboardFixture";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../services/dashboardApi", () => ({
  dashboardApi: {
    all: vi.fn(),
    dismissAlert: vi.fn(),
    restoreAlerts: vi.fn(),
  },
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("HomePage dashboard", () => {
  beforeEach(() => {
    vi.mocked(dashboardApi.all).mockResolvedValue(dashboardFixture());
  });

  it("renders the eight widgets, each with a ver-todo link", async () => {
    renderPage();
    for (const title of [
      "dashboard.summary.title",
      "dashboard.wishlist.title",
      "dashboard.scans.title",
      "dashboard.movers.title",
      "dashboard.activity.title",
      "dashboard.valueChart.title",
      "dashboard.quality.title",
    ]) {
      expect(await screen.findByRole("region", { name: title })).toBeInTheDocument();
    }
    // The alerts title carries the pending count.
    expect(screen.getByRole("region", { name: /dashboard\.alerts\.title/ })).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /dashboard\.seeAll/ });
    expect(links).toHaveLength(8);
    expect(links.map((l) => l.getAttribute("href"))).toContain("/dashboard/value-history");
  });

  it("shows the money, the gain and the goal progress of the summary", async () => {
    renderPage();
    const summary = await screen.findByRole("region", { name: "dashboard.summary.title" });
    expect(within(summary).getByText(/\$110/)).toBeInTheDocument();
    expect(within(summary).getByText("+57.1 %")).toBeInTheDocument();
    expect(within(summary).getByText("1 / 4")).toBeInTheDocument();
  });

  it("lists the 30 day movers with percentages and the verdict badge", async () => {
    renderPage();
    const movers = await screen.findByRole("region", { name: "dashboard.movers.title" });
    expect(within(movers).getByText("-20.0 %", { selector: "strong" })).toBeInTheDocument();
    expect(within(movers).getByText("+50.0 %", { selector: "strong" })).toBeInTheDocument();
    expect(within(movers).getByText("priceWatch.verdict.real_down")).toBeInTheDocument();
  });

  it("shows the error state when the request fails", async () => {
    vi.mocked(dashboardApi.all).mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText("errors.loadFailed")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderPage();
    await screen.findByRole("region", { name: "dashboard.summary.title" });
    expect(await axe(container)).toHaveNoViolations();
  });
});
