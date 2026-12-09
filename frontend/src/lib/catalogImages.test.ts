import { describe, expect, it } from "vitest";
import type { CatalogImage } from "../types/catalogSearch";
import {
  assignImage,
  isUnassigned,
  mergeImages,
  moveUnassigned,
  removeImage,
  splitImages,
} from "./catalogImages";

const img = (url: string, type = "box_front"): CatalogImage => ({
  url, type, manual: true, localUrl: url,
});
const urls = (list: CatalogImage[]) => list.map((i) => i.url);

describe("catalogImages", () => {
  const all = [img("a"), img("u1", "unassigned"), img("b", "disc"), img("u2", "unassigned")];

  it("splits classified from unassigned keeping order", () => {
    const { classified, unassigned } = splitImages(all);
    expect(urls(classified)).toEqual(["a", "b"]);
    expect(urls(unassigned)).toEqual(["u1", "u2"]);
    expect(isUnassigned(all[1] as CatalogImage)).toBe(true);
  });

  it("merge puts classified first so the cover is never an unclassified picture", () => {
    expect(urls(mergeImages([img("a")], [img("u", "unassigned")]))).toEqual(["a", "u"]);
  });

  it("assignImage sets the part and appends it after the classified ones", () => {
    const next = assignImage(all, "u1", "cartridge");
    expect(urls(next)).toEqual(["a", "b", "u1", "u2"]);
    expect(next.find((i) => i.url === "u1")?.type).toBe("cartridge");
  });

  it("assignImage as cover moves it to the front", () => {
    const next = assignImage(all, "u2", "box_front", true);
    expect(urls(next)).toEqual(["u2", "a", "b", "u1"]);
  });

  it("assignImage ignores unknown or already classified pictures", () => {
    expect(assignImage(all, "a", "disc")).toBe(all);
    expect(assignImage(all, "zzz", "disc")).toBe(all);
  });

  it("removeImage drops only the chosen picture", () => {
    expect(urls(removeImage(all, "u1"))).toEqual(["a", "b", "u2"]);
  });

  it("moveUnassigned reorders within the unclassified group and respects the edges", () => {
    expect(urls(moveUnassigned(all, "u2", -1))).toEqual(["a", "b", "u2", "u1"]);
    expect(moveUnassigned(all, "u1", -1)).toBe(all);
    expect(moveUnassigned(all, "u2", 1)).toBe(all);
  });
});
