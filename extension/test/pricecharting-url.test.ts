// URL corregida por el usuario: la extensión lee SIEMPRE la URL del watch,
// las 6 condiciones y el nombre de la página (el backend lo compara con el ítem).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fallbackFor, PRICECHARTING_SELECTORS } from "@/shared/adapters";
import { extractInPage } from "@/shared/extract";
import { toObservation } from "@/background/runner";
import { readPageInTab } from "@/background/tabReader";
import type { PageReading } from "@/types";
import { makeWatch } from "./helpers";

const FIXED = "https://www.pricecharting.com/game/nintendo-64/zelda-ocarina-of-time";

const PAGE = `<head><title>Zelda</title></head><body>
<h1 id="product_name">Zelda: Ocarina of Time <br>Nintendo 64</h1>
<table><tr>
<td id="used_price"><span class="price js-price">$38.50</span></td>
<td id="complete_price"><span class="price js-price">$74.00</span></td>
<td id="new_price"><span class="price js-price">$410.00</span></td>
<td id="graded_price"><span class="price js-price">$960.00</span></td>
<td id="box_only_price"><span class="price js-price">$21.00</span></td>
<td id="manual_only_price"><span class="price js-price">$12.25</span></td>
</tr></table></body>`;

beforeEach(() => {
  document.documentElement.innerHTML = PAGE;
});

describe("PriceCharting con URL corregida", () => {
  it("lee las 6 condiciones y el nombre de la página", async () => {
    const r = await extractInPage(PRICECHARTING_SELECTORS, 0, 300, {
      fallback: fallbackFor(FIXED, PRICECHARTING_SELECTORS),
      title: "Zelda Ocarina of Time",
    });
    expect(r.extraTexts).toEqual({
      loose: "$38.50", cib: "$74.00", new: "$410.00",
      graded: "$960.00", box_only: "$21.00", manual_only: "$12.25",
    });
    expect(r.nameText).toContain("Zelda: Ocarina of Time");
    const obs = toObservation(makeWatch("w", "pricecharting.com", { selectors: PRICECHARTING_SELECTORS }), {
      ...r, resolvedUrl: FIXED,
    } as PageReading);
    expect(obs.name_text).toContain("Ocarina of Time");
    expect(Object.keys(obs.extra_texts ?? {})).toHaveLength(6);
  });
});

describe("readPageInTab", () => {
  const created: string[] = [];
  beforeEach(() => {
    created.length = 0;
    const reading: PageReading = {
      nameText: "Zelda", priceText: "$74.00", priceFound: true, finalUrl: FIXED,
    } as PageReading;
    vi.stubGlobal("chrome", {
      permissions: { contains: vi.fn().mockResolvedValue(true) },
      tabs: {
        create: vi.fn(async ({ url }: { url: string }) => { created.push(url); return { id: 7 }; }),
        update: vi.fn().mockResolvedValue({}),
        remove: vi.fn().mockResolvedValue(undefined),
        get: vi.fn().mockResolvedValue({ status: "complete" }),
        onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      scripting: { executeScript: vi.fn().mockResolvedValue([{ result: reading }]) },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("abre exactamente la URL del watch (la corregida por el usuario)", async () => {
    const watch = makeWatch("w", "www.pricecharting.com", { url: FIXED, selectors: PRICECHARTING_SELECTORS });
    const reading = await readPageInTab(watch);
    expect(created).toEqual([FIXED]);
    expect(reading.resolvedUrl).toBeUndefined(); // sin redirección: nada que re-resolver
  });
});
