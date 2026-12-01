import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AlertsWidget, MoversWidget, ValueHistoryWidget } from "./Widgets";
import { dashboardApi } from "../../services/dashboardApi";
import { dashboardFixture } from "../../test/dashboardFixture";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) =>
      o && "count" in o ? `${key}:${String(o.count)}` : key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../../services/dashboardApi", () => ({
  dashboardApi: { dismissAlert: vi.fn(), restoreAlerts: vi.fn() },
}));

function wrap(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("dashboard widgets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(dashboardApi.dismissAlert).mockResolvedValue(undefined);
  });

  it("switches the movers window with the 7 / 30 / 90 selector", async () => {
    const user = userEvent.setup();
    wrap(<MoversWidget data={dashboardFixture().movers} />);
    expect(screen.getByText("-20.0 %", { selector: "strong" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "dashboard.movers.days:7" }));
    expect(screen.queryByText("-20.0 %", { selector: "strong" })).not.toBeInTheDocument();
    expect(screen.getAllByText("dashboard.movers.none").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "dashboard.movers.days:30" }));
    expect(screen.getByText("-20.0 %", { selector: "strong" })).toBeInTheDocument();
  });

  it("dismisses an alert by its key", async () => {
    const user = userEvent.setup();
    wrap(<AlertsWidget data={dashboardFixture().alerts} />);
    await user.click(screen.getByRole("button", { name: "dashboard.alerts.dismissOne" }));
    await waitFor(() =>
      expect(dashboardApi.dismissAlert).toHaveBeenCalledWith("under_target:k1:80.00", expect.anything()),
    );
  });

  it("toggles the history chart between USD and ARS", async () => {
    const user = userEvent.setup();
    wrap(<ValueHistoryWidget data={dashboardFixture().valueHistory} />);
    const cells = () => screen.getAllByRole("cell", { hidden: true }).map((c) => c.textContent ?? "");
    expect(cells().some((c) => c.includes("110.00"))).toBe(true);
    await user.click(screen.getByRole("button", { name: "ARS" }));
    expect(screen.getByRole("button", { name: "ARS" })).toHaveAttribute("aria-pressed", "true");
    expect(cells().some((c) => /110[.,]000/.test(c))).toBe(true);
  });
});
