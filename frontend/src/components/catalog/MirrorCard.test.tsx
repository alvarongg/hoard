import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { MirrorCard } from "./MirrorCard";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && "done" in opts ? `Offline images: ${opts.done}/${opts.total}` : key,
  }),
}));

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MirrorCard />
    </QueryClientProvider>,
  );
}

describe("MirrorCard", () => {
  it("shows progress N/M, disk usage and the failures list", async () => {
    const user = userEvent.setup();
    const { container } = renderCard();
    expect(await screen.findByTestId("mirror-progress")).toHaveTextContent("Offline images: 100/120");
    expect(screen.getByRole("progressbar", { hidden: true })).toBeInTheDocument();
    await user.click(screen.getByText("catalogUx.mirror.failures"));
    expect(await screen.findByText(/HTTP 404/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("offers resume and retry-failed actions", async () => {
    renderCard();
    expect(await screen.findByRole("button", { name: "catalogUx.mirror.resume" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "catalogUx.mirror.retryFailed" })).toBeEnabled();
  });
});
