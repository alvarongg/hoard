import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe } from "jest-axe";
import { ItemHistory } from "./ItemHistory";
import { formatAuditValue } from "./AuditEntryRow";
import type { AuditEntry } from "../../types/audit";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

const audit = vi.hoisted(() => ({ result: {} as Record<string, unknown> }));
vi.mock("../../hooks/useAudit", () => ({ useAudit: () => audit.result }));

const entry = (over: Partial<AuditEntry>): AuditEntry => ({
  id: "a1",
  entityType: "collection_item",
  entityId: "i1",
  entityLabel: "Zelda",
  action: "updated",
  field: "condition",
  oldValue: "good",
  newValue: "mint",
  actorName: "ana",
  createdAt: "2026-12-01T10:00:00",
  ...over,
});

describe("ItemHistory", () => {
  beforeEach(() => {
    audit.result = { data: [], isLoading: false, isError: false, refetch: vi.fn() };
  });

  it("explains when there are no changes", () => {
    render(<ItemHistory itemId="i1" />);
    expect(screen.getByText("history.empty")).toBeInTheDocument();
  });

  it("shows who changed which field from what to what", () => {
    audit.result = { ...audit.result, data: [entry({})] };
    render(<ItemHistory itemId="i1" />);
    expect(screen.getByText(/ana/)).toBeInTheDocument();
    expect(screen.getByText("condition")).toBeInTheDocument();
    expect(screen.getByText(/good → mint/)).toBeInTheDocument();
  });

  it("describes non-edit events by action", () => {
    audit.result = {
      ...audit.result,
      data: [entry({ id: "a2", action: "deleted", field: null, actorName: null })],
    };
    render(<ItemHistory itemId="i1" />);
    expect(screen.getByText("history.actions.deleted")).toBeInTheDocument();
    expect(screen.getByText(/history.system/)).toBeInTheDocument();
  });

  it("shows an error with retry when loading fails", () => {
    audit.result = { ...audit.result, isError: true, data: undefined };
    render(<ItemHistory itemId="i1" />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    audit.result = { ...audit.result, data: [entry({})] };
    const { container } = render(<ItemHistory itemId="i1" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("formatAuditValue", () => {
  it("uses the placeholder for blanks and JSON for objects", () => {
    expect(formatAuditValue(null, "(empty)")).toBe("(empty)");
    expect(formatAuditValue("", "(empty)")).toBe("(empty)");
    expect(formatAuditValue(false, "(empty)")).toBe("false");
    expect(formatAuditValue({ a: 1 }, "(empty)")).toBe('{"a":1}');
  });
});
