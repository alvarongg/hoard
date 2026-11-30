import { describe, expect, it, vi } from "vitest";
import { describeApiError, HoardClient } from "@/background/client";

function make(response: Response | Error, token = "hoard_abc") {
  const fetchFn = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  const client = new HoardClient({
    fetchFn: fetchFn as unknown as typeof fetch,
    loadSettings: async () => ({ backendUrl: "http://x:8085/", token }),
  });
  return { client, fetchFn };
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

describe("HoardClient", () => {
  it("manda Bearer y usa /api bajo el backend", async () => {
    const { client, fetchFn } = make(json({ ok: true, user: "alvaro", fx: {} }));
    const r = await client.ping();
    expect(r.ok).toBe(true);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://x:8085/api/extension/ping");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer hoard_abc");
  });

  it("sin token no llama a la red", async () => {
    const { client, fetchFn } = make(json({}), "");
    expect(await client.ping()).toEqual({ ok: false, error: "no_token" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [422, "validation"],
    [500, "server"],
  ])("mapea HTTP %s a %s", async (status, error) => {
    const { client } = make(json({ detail: "x" }, status));
    expect(await client.watches()).toMatchObject({ ok: false, error, status });
  });

  it("mapea fallos de red", async () => {
    const { client } = make(new Error("down"));
    expect(await client.watches()).toMatchObject({ ok: false, error: "network" });
  });

  it("codifica la búsqueda de wishlist", async () => {
    const { client, fetchFn } = make(json([]));
    await client.wishlist("zelda & link");
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toContain("/extension/wishlist?q=zelda%20%26%20link");
  });

  it("envía la observación por POST y recorta el error a 500 caracteres", async () => {
    const { client, fetchFn } = make(json({}, 201));
    await client.observation("w 1", { ok: false, error: "e".repeat(900) });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://x:8085/api/extension/watches/w%201/observations");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string).error).toHaveLength(500);
  });

  it("crea watches con POST JSON", async () => {
    const { client, fetchFn } = make(json({ id: "1" }, 201));
    await client.createWatch({ wishlist_item_id: "i", url: "https://a.com", selectors: {}, interval_minutes: 360, currency_hint: null });
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(init.body as string)).toMatchObject({ interval_minutes: 360 });
  });
});

describe("describeApiError", () => {
  it("pide re-vincular ante 401", () => {
    expect(describeApiError({ error: "unauthorized" })).toMatch(/re-vinculá/);
  });
});
