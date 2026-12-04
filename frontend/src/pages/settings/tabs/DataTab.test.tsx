import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { DataTab } from "./DataTab";

expect.extend(toHaveNoViolations);

const canWrite = vi.hoisted(() => ({ value: true }));
vi.mock("../../../hooks/useCanWrite", () => ({ useCanWrite: () => canWrite.value }));
vi.mock("../../../hooks/useAuth", () => ({ useAuth: () => ({ user: { role: "viewer" } }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const renderTab = () => render(<MemoryRouter><DataTab /></MemoryRouter>);

describe("DataTab", () => {
  it("renders every destination as a whole-card link when writing is allowed", () => {
    canWrite.value = true;
    renderTab();
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("keeps write destinations as muted cards (no link) for read-only accounts", async () => {
    canWrite.value = false;
    const { container } = renderTab();
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(container.querySelectorAll('[aria-disabled="true"]')).toHaveLength(2);
    expect(await axe(container)).toHaveNoViolations();
  });
});
