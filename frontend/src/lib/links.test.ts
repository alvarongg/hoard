import { describe, expect, it } from "vitest";
import { classifyUrl, youtubeEmbedUrl } from "./links";

const ID = "dQw4w9WgXcQ";

describe("classifyUrl", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}&t=3s`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=x`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
  ])("detects YouTube and its video id for %s", (url) => {
    expect(classifyUrl(url)).toMatchObject({ provider: "youtube", videoId: ID, suggestedKind: "video" });
  });

  it("treats YouTube Music as a normal web link", () => {
    expect(classifyUrl(`https://music.youtube.com/watch?v=${ID}`)?.provider).toBe("web");
  });

  it("detects Vimeo as a video without embed id", () => {
    expect(classifyUrl("https://vimeo.com/123")).toMatchObject({ provider: "vimeo", videoId: null });
  });

  it.each([
    ["https://www.amazon.com/dp/B0", "purchase"],
    ["https://articulo.mercadolibre.com.ar/MLA-1", "purchase"],
    ["https://x.com/files/nes.pdf", "manual"],
    ["https://x.com/schematic-v2", "diagram"],
    ["https://x.com/blog", "other"],
  ])("suggests a kind for %s", (url, kind) => {
    expect(classifyUrl(url)?.suggestedKind).toBe(kind);
  });

  it.each(["", "not a url", "javascript:alert(1)", "data:text/html,x", "ftp://x.com/a"])(
    "returns null for %j",
    (url) => {
      expect(classifyUrl(url)).toBeNull();
    },
  );

  it("builds the privacy-friendly embed URL", () => {
    expect(youtubeEmbedUrl(ID)).toBe(`https://www.youtube-nocookie.com/embed/${ID}`);
  });
});
