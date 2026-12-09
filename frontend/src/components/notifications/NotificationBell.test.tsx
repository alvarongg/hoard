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

  it("exposes a named popup button of type button with a hidden emoji", () => {
    renderBell();
    const button = screen.getByRole("button", { name: /notifications\.bell/ });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("aria-haspopup", "true");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button.querySelector('[aria-hidden="true"]')).toHaveTextContent("🔔");
  });

  it("opens the list and links reminders to the item or the planner page", async () => {
    renderBell();
    await userEvent.click(screen.getByRole("button", { name: /notifications\.bell/ }));
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/collections/c1/items/i1");
    expect(links[1]).toHaveAttribute("href", "/maintenance");
  });

  it("pins the panel to the viewport edges on phones and scrolls long lists", async () => {
    renderBell();
    await userEvent.click(screen.getByRole("button", { name: /notifications\.bell/ }));
    const panel = screen.getByRole("region", { name: "notifications.title" });
    expect(panel.className).toMatch(/\bfixed inset-x-2\b/);
    expect(panel.className).toContain("overflow-y-auto");
    expect(panel.className).toContain("sm:absolute");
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

describe("NotificationBell stock alerts", () => {
  it("links last-one and back-in-stock alerts to the wishlist item", async () => {
    mockUse.mockReturnValue({
      data: {
        count: 2,
        criticalCount: 0,
        items: [
          { key: "s1", kind: "stock_last_one", severity: "warning", itemTitle: "Zelda II", wishlistItemId: "w9", watchId: "x", relatedId: "x", days: 0, detail: "shop.example.com" },
          { key: "s2", kind: "stock_back", severity: "info", itemTitle: "Mario", wishlistItemId: "w8", watchId: "y", relatedId: "y", days: 1, detail: "otra.example.com" },
        ],
      },
    });
    renderBell();
    await userEvent.click(screen.getByRole("button", { name: /notifications\.bell/ }));
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/wishlist/w9");
    expect(links[0]).toHaveTextContent("notifications.kind.stock_last_one");
    expect(links[1]).toHaveAttribute("href", "/wishlist/w8");
  });
});

describe("NotificationBell consumable alerts", () => {
  it("links low and out-of-stock consumables to the stock page", async () => {
    mockUse.mockReturnValue({
      data: {
        count: 2,
        criticalCount: 1,
        items: [
          { key: "c1", kind: "consumable_out", severity: "critical", itemTitle: "CR2032", relatedId: "c1", days: 0, detail: "0/5 u" },
          { key: "c2", kind: "consumable_low", severity: "warning", itemTitle: "Alcohol", relatedId: "c2", days: 0, detail: "1/2 l" },
        ],
      },
    });
    renderBell();
    await userEvent.click(screen.getByRole("button", { name: /notifications\.bell/ }));
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/accessories");
    expect(links[0]).toHaveTextContent("notifications.kind.consumable_out");
    expect(links[1]).toHaveAttribute("href", "/accessories");
  });
});
