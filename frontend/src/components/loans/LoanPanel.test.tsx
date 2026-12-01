import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
}));

const lend = { mutate: vi.fn(), isPending: false, isError: false };
const markReturned = { mutate: vi.fn(), isPending: false };
const mockItemLoans = vi.fn();
vi.mock("../../hooks/useLoans", () => ({ useItemLoans: () => mockItemLoans() }));

import { LoanPanel } from "./LoanPanel";

describe("LoanPanel", () => {
  it("lends the item with the typed borrower and deadline", async () => {
    mockItemLoans.mockReturnValue({ data: [], lend, markReturned });
    render(<LoanPanel collectionItemId="i1" />);
    await userEvent.type(screen.getByLabelText("loans.borrower"), "Ana");
    await userEvent.click(screen.getByRole("button", { name: "loans.lend" }));
    expect(lend.mutate).toHaveBeenCalledWith(
      { borrowerName: "Ana", borrowerContact: null, expectedReturn: null },
      expect.anything(),
    );
  });

  it("shows the active loan with a return button instead of the form", async () => {
    mockItemLoans.mockReturnValue({
      data: [
        {
          id: "l1",
          borrowerName: "Ana",
          loanedAt: "2026-11-01",
          expectedReturn: "2026-11-10",
          returnedAt: null,
          status: "active",
          isOverdue: true,
          daysOverdue: 3,
        },
      ],
      lend,
      markReturned,
    });
    const { container } = render(<LoanPanel collectionItemId="i1" />);
    expect(screen.queryByLabelText("loans.borrower")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "loans.markReturned" }));
    expect(markReturned.mutate).toHaveBeenCalledWith("l1");
    expect(await axe(container)).toHaveNoViolations();
  });
});
