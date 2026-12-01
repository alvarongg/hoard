import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
}));

const mockUse = vi.fn();
vi.mock("../../hooks/useNotifications", () => ({ useNotifications: () => mockUse() }));

import { NotificationBell } from "./NotificationBell";

const SAMPLE = {
  count: 2,
  criticalCount: 1,
  items: [
    {
      key: "a",
      kind: "loan_overdue",
      severity: "critical",
      itemTitle: "Zelda",
      collectionId: "c1",
      collectionItemId: "i1",
      relatedId: "l1",
      days: 3,
      detail: "Ana",
    },
    {
      key: "b",
      kind: "maintenance_due_soon",
      severity: "info",
      itemTitle: "Mario",
      collectionId: null,
      collectionItemId: "i2",
      relatedId: "m1",
      days: 5,
      detail: "battery",
    },
  ],
};

function renderBell() {
  return render(
    <MemoryRouter>
      <NotificationBell />
    </MemoryRouter>,
  );
}

describe("NotificationBell", () => {
  beforeEach(() => mockUse.mockReturnValue({ data: SAMPLE }));

  it("shows the reminder count in its accessible name", () => {
    renderBell();
    expect(screen.getByRole("button", { name: /notifications\.bell.*"count":2/ })).toBeInTheDocument();
  });

  it("opens the list and links reminders to the item or the planner page", async () => {
    renderBell();
    await userEvent.click(screen.getByRole("button", { name: /notifications\.bell/ }));
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/collections/c1/items/i1");
    expect(links[1]).toHaveAttribute("href", "/maintenance");
  });

  it("closes with Escape and returns focus to the button", async () => {
    renderBell();
    const button = screen.getByRole("button", { name: /notifications\.bell/ });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Escape}");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("shows an empty message when nothing is pending", async () => {
    mockUse.mockReturnValue({ data: { items: [], count: 0, criticalCount: 0 } });
    renderBell();
    await userEvent.click(screen.getByRole("button", { name: /notifications\.bell/ }));
    expect(screen.getByText("notifications.empty")).toBeInTheDocument();
  });

  it("has no accessibility violations when open", async () => {
    const { container } = renderBell();
    await userEvent.click(screen.getByRole("button", { name: /notifications\.bell/ }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
