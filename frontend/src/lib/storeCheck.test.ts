import { describe, it, expect } from "vitest";
import { computeVerdict } from "./storeCheck";
import type { SearchHit } from "../types/dashboard";
import type { WishlistItem } from "../types/wishlist";

const hit = { id: "h1" } as SearchHit;
const wish = { id: "w1" } as WishlistItem;

describe("computeVerdict", () => {
  it("returns owned when a copy exists, even if also wanted", () => {
    expect(computeVerdict([hit], [wish], true).kind).toBe("owned");
  });
  it("returns wanted when only the wishlist matches", () => {
    expect(computeVerdict([], [wish], true).kind).toBe("wanted");
  });
  it("returns none when nothing matches and the owned search worked", () => {
    expect(computeVerdict([], [], true).kind).toBe("none");
  });
  it("returns unknown, never none, when the owned search failed", () => {
    expect(computeVerdict(undefined, [], false).kind).toBe("unknown");
  });
  it("still reports wanted when the owned search failed", () => {
    expect(computeVerdict(undefined, [wish], false).kind).toBe("wanted");
  });
});
