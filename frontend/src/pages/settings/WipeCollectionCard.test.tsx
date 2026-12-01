import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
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

describe("WipeCollectionCard", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("needs the phrase, the sum and the final button before calling the wipe", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(200, challenge))
      .mockResolvedValueOnce(json(200, { deleted: { items: 5, collections: 2 }, backup: "b.tar.gz" }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderCard();
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.click(screen.getByRole("button", { name: "wipe.start" }));
    const next = await screen.findByRole("button", { name: "wipe.next", hidden: true });
    expect(next).toBeDisabled();

    const [phraseInput, sumInput] = screen.getAllByRole("textbox", { hidden: true });
    await userEvent.type(phraseInput!, "borrar mi coleccion");
    expect(next).toBeDisabled(); // sum still missing
    await userEvent.type(sumInput!, "41");
    expect(next).toBeDisabled(); // wrong sum
    await userEvent.clear(sumInput!);
    await userEvent.type(sumInput!, "42");
    expect(next).toBeEnabled();
    await userEvent.click(next);

    expect(fetchMock).toHaveBeenCalledTimes(1); // nothing deleted yet
    await userEvent.click(await screen.findByRole("button", { name: "wipe.yesDelete", hidden: true }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      challenge_id: "c1",
      answer: 42,
      phrase: "borrar mi coleccion",
    });
    expect(await screen.findByRole("status")).toHaveTextContent("b.tar.gz");
  });

  it("cancelling at the last step deletes nothing", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(200, challenge));
    vi.stubGlobal("fetch", fetchMock);
    renderCard();
    await userEvent.click(screen.getByRole("button", { name: "wipe.start" }));
    const [phraseInput, sumInput] = await screen.findAllByRole("textbox", { hidden: true });
    await userEvent.type(phraseInput!, "BORRAR MI COLECCION");
    await userEvent.type(sumInput!, "42");
    await userEvent.click(screen.getByRole("button", { name: "wipe.next", hidden: true }));
    await userEvent.click(await screen.findByRole("button", { name: "wipe.noKeep", hidden: true }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows the server error and requires starting over", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce(json(200, challenge))
        .mockResolvedValueOnce(json(503, { detail: "No se pudo crear el backup previo" })),
    );
    renderCard();
    await userEvent.click(screen.getByRole("button", { name: "wipe.start" }));
    const [phraseInput, sumInput] = await screen.findAllByRole("textbox", { hidden: true });
    await userEvent.type(phraseInput!, "BORRAR MI COLECCION");
    await userEvent.type(sumInput!, "42");
    await userEvent.click(screen.getByRole("button", { name: "wipe.next", hidden: true }));
    await userEvent.click(await screen.findByRole("button", { name: "wipe.yesDelete", hidden: true }));
    expect(await screen.findByRole("alert")).toHaveTextContent("backup previo");
  });
});
