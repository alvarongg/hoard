import "fake-indexeddb/auto";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { SyncStatusPanel } from "./SyncStatusPanel";
import { enqueue, markFailed, markConflict, _resetDb } from "../../offline/queue";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
}
const op = (endpoint: string) => ({
  entityType: "collections",
  entityId: "c1",
  method: "PUT" as const,
  endpoint,
  body: { name: "mine" },
  entityUpdatedAt: null,
});

describe("SyncStatusPanel", () => {
  beforeEach(async () => {
    await _resetDb();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase("hoard-offline");
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
    // Offline: nothing is drained, so counts stay as enqueued.
    setOnline(false);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ name: "server" }) }),
    );
  });
  afterEach(() => {
    setOnline(true);
    vi.unstubAllGlobals();
  });

  it("renders nothing when the queue is empty", async () => {
    const { container } = render(<SyncStatusPanel />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("shows counts, failed ops and conflicts with accessible controls", async () => {
    await enqueue(op("/collections/p"));
    const f = await enqueue(op("/collections/f"));
    const c = await enqueue(op("/collections/c"));
    await markFailed(f.id, "HTTP 422");
    await markConflict(c.id);

    const { container } = render(<SyncStatusPanel />);
    const toggle = await screen.findByRole("button", { name: /offline.panel.open \(3\)/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "offline.panel.title" })).toBeInTheDocument();
    expect(screen.getByText("offline.sync.pending: 1")).toBeInTheDocument();
    expect(screen.getByText("offline.sync.failed: 1")).toBeInTheDocument();
    expect(screen.getByText(/HTTP 422/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "offline.conflict.keepLocal" })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("discarding a failed operation removes it", async () => {
    const f = await enqueue(op("/collections/f"));
    await markFailed(f.id, "HTTP 422");
    render(<SyncStatusPanel />);
    await userEvent.click(await screen.findByRole("button", { name: /offline.panel.open/ }));
    await userEvent.click(screen.getByRole("button", { name: "offline.discard" }));
    await waitFor(() => expect(screen.queryByText(/HTTP 422/)).not.toBeInTheDocument());
  });

  it("is operable with the keyboard", async () => {
    await enqueue(op("/collections/p"));
    render(<SyncStatusPanel />);
    const toggle = await screen.findByRole("button", { name: /offline.panel.open/ });
    toggle.focus();
    await userEvent.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
