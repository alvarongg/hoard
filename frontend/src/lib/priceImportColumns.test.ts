import { describe, expect, it } from "vitest";
import { guessMapping, isMappingComplete, readColumns } from "./priceImportColumns";

describe("readColumns", () => {
  it("reads a semicolon CSV header with BOM and quotes", () => {
    expect(readColumns('\uFEFF"name";price;date\nTetris;5;2026-01-01')).toEqual([
      "name",
      "price",
      "date",
    ]);
  });

  it("reads the union of keys of a JSON list or wrapped list", () => {
    expect(readColumns('[{"a":1},{"b":2}]')).toEqual(["a", "b"]);
    expect(readColumns('{"items":[{"x":1}]}')).toEqual(["x"]);
  });

  it("returns empty for empty or broken input", () => {
    expect(readColumns("")).toEqual([]);
    expect(readColumns("[{bad")).toEqual([]);
  });
});

describe("guessMapping", () => {
  it("maps English and Spanish headers", () => {
    expect(guessMapping(["Titulo", "Precio", "Fecha", "EAN", "other"])).toEqual({
      name: "Titulo",
      price: "Precio",
      priceDate: "Fecha",
      ean: "EAN",
    });
  });
});

describe("isMappingComplete", () => {
  it("needs a price and a matching field", () => {
    expect(isMappingComplete({ price: "p" })).toBe(false);
    expect(isMappingComplete({ ean: "e" })).toBe(false);
    expect(isMappingComplete({ price: "p", sku: "s" })).toBe(true);
  });
});
