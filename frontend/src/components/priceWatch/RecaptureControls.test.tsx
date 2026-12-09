import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { RecaptureControls } from "./RecaptureControls";
import { EXTENSION_ID, recaptureWatch } from "../../lib/extensionLink";
import type { PriceWatch } from "../../types/priceWatch";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, o?: Record<string, unknown>) => (o && "field" in o ? `${key}:${String(o.field)}` : key) }),
}));

const WATCH_ID = "6997ce35-3ec5-48ca-91b0-35b49b5d9a3b";
const watch = {
  id: WATCH_ID, wishlistItemId: "i1", url: "https://shop.example/p?c=1", domain: "shop.example",
  selectors: { price: { css: "#p" } }, intervalMinutes: 360, enabled: true,
} as unknown as PriceWatch;

type Reply = unknown;
function stubExtension(reply: Reply | null) {
  const sendMessage = vi.fn((_id: string, _msg: unknown, cb: (r: unknown) => void) => cb(reply));
  vi.stubGlobal("chrome", { runtime: { sendMessage, lastError: undefined } });
  return sendMessage;
}
afterEach(() => vi.unstubAllGlobals());

const ui = (props: Partial<React.ComponentProps<typeof RecaptureControls>> = {}) =>
  render(<MemoryRouter><RecaptureControls watch={watch} {...props} /></MemoryRouter>);

describe("recaptureWatch", () => {
  it("sends a recapture message to the extension id with the watch, url and field", async () => {
    const send = stubExtension({ ok: true });
    expect(await recaptureWatch(WATCH_ID, { url: "https://shop.example/q", field: "stock" })).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith(EXTENSION_ID, { type: "recapture", watchId: WATCH_ID, url: "https://shop.example/q", field: "stock" }, expect.any(Function));
  });
  it("reports not_installed when nobody answers", async () => {
    stubExtension(null);
    expect(await recaptureWatch(WATCH_ID)).toEqual({ ok: false, reason: "not_installed" });
  });
  it("reports not_installed when chrome.runtime does not exist (Firefox, Safari)", async () => {
    vi.stubGlobal("chrome", undefined);
    expect(await recaptureWatch(WATCH_ID)).toEqual({ ok: false, reason: "not_installed" });
  });
  it("maps an old extension (unknown message type) to outdated", async () => {
    stubExtension({ ok: false, error: "bad_request", detail: "tipo desconocido: recapture" });
    expect(await recaptureWatch(WATCH_ID)).toMatchObject({ ok: false, reason: "outdated" });
  });
  it("passes through known failures and normalises unknown ones", async () => {
    stubExtension({ ok: false, error: "needs_permission", detail: "x" });
    expect(await recaptureWatch(WATCH_ID)).toMatchObject({ reason: "needs_permission" });
    stubExtension({ ok: false, error: "weird" });
    expect(await recaptureWatch(WATCH_ID)).toMatchObject({ reason: "bad_request" });
  });
});

describe("RecaptureControls", () => {
  it("starts the recapture for the saved url and confirms", async () => {
    const send = stubExtension({ ok: true });
    ui();
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.recapture.button" }));
    expect(send.mock.calls[0]?.[1]).toEqual({ type: "recapture", watchId: WATCH_ID });
    expect(await screen.findByRole("status")).toHaveTextContent("priceWatch.recapture.started");
  });

  it("sends the edited url and the chosen field", async () => {
    const send = stubExtension({ ok: true });
    ui({ url: "https://shop.example/other?color=red", withFields: true });
    await userEvent.click(screen.getByRole("button", { name: /pickField:priceWatch.edit.fields.price/ }));
    expect(send.mock.calls[0]?.[1]).toEqual({ type: "recapture", watchId: WATCH_ID, url: "https://shop.example/other?color=red", field: "price" });
  });

  it("shows clear instructions with a link to the extension settings when it is not installed", async () => {
    stubExtension(null);
    ui();
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.recapture.button" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("priceWatch.recapture.errors.not_installed");
    expect(screen.getByRole("link", { name: "priceWatch.recapture.openExtensionSettings" })).toHaveAttribute("href", "/settings/extension");
  });

  it("does not link to settings for errors that settings cannot fix", async () => {
    stubExtension({ ok: false, error: "needs_permission" });
    ui();
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.recapture.button" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("priceWatch.recapture.errors.needs_permission"));
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("offers the PriceCharting URL editor instead of selector recapture", async () => {
    const send = stubExtension({ ok: true });
    const onEditUrl = vi.fn();
    render(<MemoryRouter><RecaptureControls watch={{ ...watch, selectors: { adapter: "pricecharting" } }} onEditUrl={onEditUrl} /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "priceWatch.recapture.button" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.recapture.editPriceChartingUrl" }));
    expect(onEditUrl).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("has no accessibility violations, including the error state", async () => {
    stubExtension(null);
    const { container } = ui({ withFields: true });
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.recapture.button" }));
    await screen.findByRole("alert");
    expect(await axe(container)).toHaveNoViolations();
  });
});

import { isOlderVersion } from "../../lib/extensionLink";

describe("isOlderVersion", () => {
  it("compares dotted versions against 0.4.0", () => {
    expect(isOlderVersion("0.3.0")).toBe(true);
    expect(isOlderVersion("0.3.9")).toBe(true);
    expect(isOlderVersion("0.4.0")).toBe(false);
    expect(isOlderVersion("0.10.0")).toBe(false);
    expect(isOlderVersion("1.0")).toBe(false);
    expect(isOlderVersion(undefined)).toBe(true);
    expect(isOlderVersion("x.y")).toBe(true);
  });
});
