import { describe, expect, it, vi } from "vitest";
import { HoardClient } from "@/background/client";

function make(response: Response) {
  const fetchFn = vi.fn(async () => response);
  const client = new HoardClient({
    fetchFn: fetchFn as unknown as typeof fetch,
    loadSettings: async () => ({ backendUrl: "http://x:8085/", token: "hoard_abc" }),
  });
  return { client, fetchFn };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = [string, RequestInit];

describe("HoardClient imágenes", () => {
  it("imageTargets envía q y la colección opcional", async () => {
    const { client, fetchFn } = make(json([]));
    await client.imageTargets("zel da", "c1");
    expect((fetchFn.mock.calls[0] as unknown as Call)[0]).toBe("http://x:8085/api/extension/image-targets?q=zel+da&collection_id=c1");
    await client.imageTargets("", "");
    expect((fetchFn.mock.calls[1] as unknown as Call)[0]).toBe("http://x:8085/api/extension/image-targets?q=");
  });
  it("imageCollections usa el endpoint de colecciones", async () => {
    const { client, fetchFn } = make(json([{ id: "c", name: "NES" }]));
    const r = await client.imageCollections();
    expect(r).toEqual({ ok: true, data: [{ id: "c", name: "NES" }] });
    expect((fetchFn.mock.calls[0] as unknown as Call)[0]).toBe("http://x:8085/api/extension/image-collections");
  });
  it("uploadImage sube multipart con Bearer y sin fijar Content-Type", async () => {
    const { client, fetchFn } = make(json({ url: "/uploads/x.webp" }, 201));
    const r = await client.uploadImage("w 1", new Blob([new Uint8Array([1, 2])], { type: "image/png" }), "a.png", { originUrl: "https://c/a.png", pageUrl: "https://p/" });
    expect(r.ok).toBe(true);
    const [url, init] = fetchFn.mock.calls[0] as unknown as Call;
    expect(url).toBe("http://x:8085/api/extension/wishlist/w%201/images");
    expect(init.method).toBe("POST");
    expect(Object.keys(init.headers as object)).toEqual(["Authorization"]);
    const form = init.body as FormData;
    expect((form.get("file") as File).name).toBe("a.png");
    expect(form.get("origin_url")).toBe("https://c/a.png");
    expect(form.get("page_url")).toBe("https://p/");
  });
  it("uploadImage omite origin_url vacío y propaga el 409", async () => {
    const { client, fetchFn } = make(json({ detail: "dup" }, 409));
    const r = await client.uploadImage("w", new Blob(["x"]), "a.png", { originUrl: "", pageUrl: "" });
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect((fetchFn.mock.calls[0] as unknown as [string, { body: FormData }])[1].body.has("origin_url")).toBe(false);
  });
});
