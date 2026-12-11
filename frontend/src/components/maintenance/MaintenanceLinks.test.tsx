import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MaintenanceLink } from "../../types/maintenance";

expect.extend(toHaveNoViolations);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ||= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ||= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    i18n: { language: "en" },
  }),
}));

const canWrite = vi.fn(() => true);
vi.mock("../../hooks/useCanWrite", () => ({ useCanWrite: () => canWrite() }));

const add = vi.fn();
const update = vi.fn();
const remove = vi.fn();
vi.mock("../../hooks/useMaintenanceLinks", () => ({
  useMaintenanceLinks: () => ({
    add: { mutate: add, isPending: false, error: null },
    update: { mutate: update, error: null },
    remove: { mutate: remove, error: null },
  }),
}));

import { BuyShortcuts, LinkCount } from "./LinkChips";
import { MaintenanceLinks } from "./MaintenanceLinks";

const YT: MaintenanceLink = {
  id: "l1", maintenanceId: "m1", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Cambiar pila",
  kind: "video", provider: "youtube", videoId: "dQw4w9WgXcQ", host: "www.youtube.com", createdAt: "",
};
const BUY: MaintenanceLink = {
  id: "l2", maintenanceId: "m1", url: "https://www.amazon.com/dp/B0", title: null,
  kind: "purchase", provider: "web", videoId: null, host: "www.amazon.com", createdAt: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  canWrite.mockReturnValue(true);
});

describe("MaintenanceLinks", () => {
  it("lists links opening in a new tab with rel noopener and a provider badge", () => {
    render(<MaintenanceLinks scheduleId="m1" links={[YT, BUY]} />);
    const link = screen.getByRole("link", { name: /Cambiar pila/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("YouTube")).toBeInTheDocument();
    expect(screen.getAllByText("amazon.com")).toHaveLength(2);
  });

  it("loads no iframe until the user clicks Watch, then shows the nocookie player", async () => {
    const { container } = render(<MaintenanceLinks scheduleId="m1" links={[YT]} />);
    expect(container.ownerDocument.querySelector("iframe")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.links.watch" }));
    const frame = container.ownerDocument.querySelector("iframe");
    expect(frame?.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(screen.getByText("maintenance.links.youtubeNotice")).toBeInTheDocument();
  });

  it("hides the Watch button when offline", () => {
    const spy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<MaintenanceLinks scheduleId="m1" links={[YT]} />);
    expect(screen.queryByRole("button", { name: "maintenance.links.watch" })).toBeNull();
    spy.mockRestore();
  });

  it("detects the provider on paste, suggests the kind and sends it on add", async () => {
    render(<MaintenanceLinks scheduleId="m1" links={[]} />);
    await userEvent.click(screen.getByLabelText("maintenance.links.url"));
    await userEvent.paste("https://www.ebay.com/itm/1");
    expect(screen.getByRole("status")).toHaveTextContent("ebay.com");
    expect(screen.getByLabelText("maintenance.links.kind")).toHaveValue("purchase");
    await userEvent.click(screen.getByRole("button", { name: "maintenance.links.add" }));
    expect(add).toHaveBeenCalledWith({ url: "https://www.ebay.com/itm/1", title: null, kind: "purchase" });
  });

  it("lets the user override the suggested kind with the select", async () => {
    render(<MaintenanceLinks scheduleId="m1" links={[]} />);
    await userEvent.type(screen.getByLabelText("maintenance.links.url"), "https://x.com/a");
    await userEvent.selectOptions(screen.getByLabelText("maintenance.links.kind"), "diagram");
    await userEvent.click(screen.getByRole("button", { name: "maintenance.links.add" }));
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ kind: "diagram" }));
  });

  it("rejects an invalid URL", async () => {
    render(<MaintenanceLinks scheduleId="m1" links={[]} />);
    await userEvent.type(screen.getByLabelText("maintenance.links.url"), "javascript:alert(1)");
    expect(screen.getByRole("button", { name: "maintenance.links.add" })).toBeDisabled();
  });

  it("changes the kind of an existing link", async () => {
    render(<MaintenanceLinks scheduleId="m1" links={[BUY]} />);
    const selects = screen.getAllByLabelText("maintenance.links.kind");
    await userEvent.selectOptions(selects[0] as HTMLElement, "manual");
    expect(update).toHaveBeenCalledWith({ id: "l2", kind: "manual" });
  });

  it("asks for confirmation before deleting", async () => {
    render(<MaintenanceLinks scheduleId="m1" links={[BUY]} />);
    await userEvent.click(screen.getByRole("button", { name: /maintenance.links.deleteNamed/ }));
    expect(remove).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.links.confirmDelete" }));
    expect(remove).toHaveBeenCalledWith("l2", expect.anything());
  });

  it("is read-only for viewers", () => {
    canWrite.mockReturnValue(false);
    render(<MaintenanceLinks scheduleId="m1" links={[YT]} />);
    expect(screen.queryByLabelText("maintenance.links.url")).toBeNull();
    expect(screen.queryByRole("button", { name: /deleteNamed/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Cambiar pila/ })).toBeInTheDocument();
  });

  it("has no accessibility violations (list and open dialog)", async () => {
    const { container } = render(<MaintenanceLinks scheduleId="m1" links={[YT, BUY]} />);
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.links.watch" }));
    expect(await axe(document.body, { iframes: false } as never)).toHaveNoViolations();
  });
});

describe("LinkChips", () => {
  it("shows the link count and nothing when empty", () => {
    const { container, rerender } = render(<LinkCount links={[YT, BUY]} />);
    expect(container).toHaveTextContent("2");
    rerender(<LinkCount links={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows Buy shortcuts only for purchase links", async () => {
    const { container } = render(<BuyShortcuts links={[YT, BUY]} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", BUY.url);
    expect(await axe(container)).toHaveNoViolations();
  });
});
