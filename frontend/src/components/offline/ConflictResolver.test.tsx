import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, afterEach, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { ConflictResolver } from "./ConflictResolver";
import type { QueuedOperation } from "../../offline/types";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const operation: QueuedOperation = {
  id: 7,
  entityType: "collections",
  entityId: "c1",
  method: "PUT",
  endpoint: "/collections/c1",
  body: { name: "local-name" },
  entityUpdatedAt: null,
  status: "conflict",
  attempts: 0,
  error: null,
  createdAt: 0,
};

describe("ConflictResolver", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the local and server versions and resolves both ways", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ name: "server-name" }) }),
    );
    const onResolve = vi.fn();
    const { container } = render(<ConflictResolver operation={operation} onResolve={onResolve} />);

    expect(screen.getByText(/local-name/)).toBeInTheDocument();
    expect(await screen.findByText(/server-name/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.click(screen.getByRole("button", { name: "offline.conflict.keepLocal" }));
    expect(onResolve).toHaveBeenLastCalledWith(7, true);
    await userEvent.click(screen.getByRole("button", { name: "offline.conflict.keepServer" }));
    expect(onResolve).toHaveBeenLastCalledWith(7, false);
  });

  it("falls back gracefully when the server copy cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<ConflictResolver operation={operation} onResolve={vi.fn()} />);
    expect(await screen.findAllByText("—")).not.toHaveLength(0);
  });
});
