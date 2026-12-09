import { describe, expect, it } from "vitest";
import { base64ToBytes, bytesToBase64, decodeDataUrl, fileNameFor, isImageMime, sniffImageMime } from "@/shared/imageBytes";

describe("imageBytes", () => {
  it("base64 ida y vuelta, también con buffers grandes", () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 251);
    expect([...base64ToBytes(bytesToBase64(big))]).toEqual([...big]);
  });
  it("decodifica data: base64 y percent-encoded", () => {
    const d = decodeDataUrl("data:image/png;base64,iVBORw0KGgo=");
    expect(d?.mime).toBe("image/png");
    expect(d?.bytes[0]).toBe(0x89);
    expect(decodeDataUrl("data:image/gif,GIF89a")?.bytes.length).toBe(6);
    expect(decodeDataUrl("nope")).toBeNull();
  });
  it("detecta el tipo real por firma", () => {
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageMime(new TextEncoder().encode("RIFF1234WEBP"))).toBe("image/webp");
    expect(sniffImageMime(new TextEncoder().encode("<html>"))).toBeNull();
  });
  it("isImageMime acepta formatos soportados y rechaza html/svg", () => {
    expect(isImageMime("image/jpeg; charset=x")).toBe(true);
    expect(isImageMime("text/html")).toBe(false);
    expect(isImageMime("image/svg+xml")).toBe(false);
    expect(isImageMime(null)).toBe(false);
  });
  it("arma un nombre de archivo seguro", () => {
    expect(fileNameFor("https://a.com/p/My%20Photo!.jpeg?x=1", "image/jpeg")).toBe("My_Photo_.jpg");
    expect(fileNameFor("data:image/png;base64,AA", "image/png")).toBe("captura.png");
    expect(fileNameFor("https://a.com/", "image/webp")).toBe("imagen.webp");
  });
});
