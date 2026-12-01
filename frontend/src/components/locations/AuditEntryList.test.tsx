import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { AuditEntryList } from "./AuditEntryList";
import type { AuditEntry } from "../../types/location";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, string>) => (o?.title ? `${k}:${o.title}` : k),
  }),
}));

const entries: AuditEntry[] = [
  { id: "1", itemId: "i1", title: "Zelda", status: "pending", previousLocationId: null, previousLocationPath: null },
  { id: "2", itemId: "i2", title: "Mario", status: "surplus", previousLocationId: "x", previousLocationPath: "Garage" },
];

describe("AuditEntryList", () => {
  it("groups entries by status and marks found", async () => {
    const onMark = vi.fn();
    render(<AuditEntryList entries={entries} isOpen onMark={onMark} />);
    expect(screen.getByRole("heading", { name: /audit.status.surplus/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "audit.markFoundLabel:Zelda" }));
    expect(onMark).toHaveBeenCalledWith("i1", "found");
  });

  it("offers no actions on surplus rows or when closed", () => {
    render(<AuditEntryList entries={entries} isOpen={false} onMark={vi.fn()} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AuditEntryList entries={entries} isOpen onMark={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
