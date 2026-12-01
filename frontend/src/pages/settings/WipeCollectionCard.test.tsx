import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { WipeCollectionCard } from "./WipeCollectionCard";

expect.extend(toHaveNoViolations);

// jsdom has no <dialog> modal API.
HTMLDialogElement.prototype.showModal = vi.fn();
HTMLDialogElement.prototype.close = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

const challenge = {
  challenge_id: "c1",
  a: 12,
  b: 30,
  phrase: "BORRAR MI COLECCION",
  expires_in: 300,
  counts: { collections: 2, items: 5, wishlist: 1, photos: 3, price_watches: 0 },
  latest_backup: null,
};

const madeBackup = {
  backup: { filename: "hoard-backup-x.tar.gz", created_at: "2026-12-01T12:00:00Z" },
  download_url: "/api/admin/collection-wipe/backup/c1/download",
};

function json(status: number, body: unknown): Response {
  return { ok: status < 400, status, statusText: String(status), json: async () => body } as Response;
}

function renderCard() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <WipeCollectionCard />
    </QueryClientProvider>,
  );
}

async function passConfirmStep() {
  await userEvent.click(screen.getByRole("button", { name: "wipe.start" }));
  const [phraseInput, sumInput] = await screen.findAllByRole("textbox", { hidden: true });
  await userEvent.type(phraseInput!, "borrar mi coleccion");
  await userEvent.type(sumInput!, "42");
  await userEvent.click(screen.getByRole("button", { name: "wipe.next", hidden: true }));
}

describe("WipeCollectionCard", () => {
  let clicked: string[];

  beforeEach(() => {
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.getAttribute("href") ?? "");
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("requires phrase and sum before moving on", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(200, challenge)));
    const { container } = renderCard();
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "wipe.start" }));
    const next = await screen.findByRole("button", { name: "wipe.next", hidden: true });
    const [phraseInput, sumInput] = screen.getAllByRole("textbox", { hidden: true });
    await userEvent.type(phraseInput!, "borrar mi coleccion");
    expect(next).toBeDisabled();
    await userEvent.type(sumInput!, "41");
    expect(next).toBeDisabled();
    await userEvent.clear(sumInput!);
    await userEvent.type(sumInput!, "42");
    expect(next).toBeEnabled();
  });

  it("with no backup: generates it, downloads the file, then allows the wipe", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(200, challenge))
      .mockResolvedValueOnce(json(200, madeBackup))
      .mockResolvedValueOnce(json(200, { deleted: { items: 5, collections: 2 }, backup: "hoard-backup-x.tar.gz" }));
    vi.stubGlobal("fetch", fetchMock);
    renderCard();
    await passConfirmStep();

    expect(screen.getByText("wipe.backupNone")).toBeInTheDocument();
    const del = screen.getByRole("button", { name: "wipe.yesDelete", hidden: true });
    expect(del).toBeDisabled(); // no backup downloaded yet

    await userEvent.click(screen.getByRole("button", { name: "wipe.backupMake", hidden: true }));
    await waitFor(() => expect(clicked).toEqual([madeBackup.download_url]));
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/admin/collection-wipe/backup");
    expect(del).toBeEnabled();

    await userEvent.click(del);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const [url, init] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(url).toMatch(/\/admin\/collection-wipe$/);
    expect(JSON.parse(String(init.body))).toEqual({
      challenge_id: "c1",
      answer: 42,
      phrase: "borrar mi coleccion",
    });
    expect(await screen.findByRole("status")).toHaveTextContent("hoard-backup-x.tar.gz");
  });

  it("mentions the existing backup but still makes a fresh one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        json(200, { ...challenge, latest_backup: { filename: "old.tar.gz", created_at: "2026-11-30T10:00:00Z" } }),
      ),
    );
    renderCard();
    await passConfirmStep();
    expect(screen.getByText(/wipe.backupExisting.*old\.tar\.gz/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "wipe.backupMake", hidden: true })).toBeInTheDocument();
  });

  it("cancelling at the last step deletes nothing", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(200, challenge));
    vi.stubGlobal("fetch", fetchMock);
    renderCard();
    await passConfirmStep();
    await userEvent.click(screen.getByRole("button", { name: "wipe.noKeep", hidden: true }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a backup failure shows the error and deletes nothing", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(200, challenge))
      .mockResolvedValueOnce(json(503, { detail: "No se pudo crear el backup; no se borró nada." }));
    vi.stubGlobal("fetch", fetchMock);
    renderCard();
    await passConfirmStep();
    await userEvent.click(screen.getByRole("button", { name: "wipe.backupMake", hidden: true }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no se borró nada");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(clicked).toEqual([]);
  });
});
