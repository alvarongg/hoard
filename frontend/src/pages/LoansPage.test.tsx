import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
}));

const markReturned = { mutate: vi.fn() };
const mockLoans = vi.fn();
vi.mock("../hooks/useLoans", () => ({
  useLoans: (status: string) => mockLoans(status),
}));

import { LoansPage } from "./LoansPage";

const LOAN = {
  id: "l1",
  collectionItemId: "i1",
  collectionId: "c1",
  itemTitle: "Zelda",
  borrowerName: "Ana",
  loanedAt: "2026-11-01",
  expectedReturn: "2026-11-10",
  returnedAt: null,
  status: "active",
  isOverdue: true,
  daysOverdue: 21,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <LoansPage />
    </MemoryRouter>,
  );
}

describe("LoansPage", () => {
  it("highlights overdue loans with a text badge and marks them returned", async () => {
    mockLoans.mockReturnValue({ data: [LOAN], isLoading: false, isError: false, markReturned });
    renderPage();
    expect(screen.getByText(/loans\.overdueDays.*21/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zelda" })).toHaveAttribute(
      "href",
      "/collections/c1/items/i1",
    );
    await userEvent.click(screen.getByRole("button", { name: /loans\.markReturnedFor/ }));
    expect(markReturned.mutate).toHaveBeenCalledWith("l1");
  });

  it("switches the filter and queries that status", async () => {
    mockLoans.mockReturnValue({ data: [], isLoading: false, isError: false, markReturned });
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "loans.filters.returned" }));
    expect(mockLoans).toHaveBeenLastCalledWith("returned");
    expect(screen.getByText("loans.empty")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    mockLoans.mockReturnValue({ data: [LOAN], isLoading: false, isError: false, markReturned });
    const { container } = renderPage();
    expect(await axe(container)).toHaveNoViolations();
  });
});
