import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import { ApiError, parseErrorDetail } from "../services/api";
import { apiFieldErrors, describeApiError } from "./apiErrors";
import { collectionFormErrors } from "./collectionFormErrors";

const t = ((key: string, opts?: Record<string, unknown>) =>
  opts?.fields ? `${key}|${String(opts.fields)}` : key) as unknown as TFunction;

describe("parseErrorDetail", () => {
  it("keeps a string detail", () => {
    expect(parseErrorDetail({ detail: "boom" })).toEqual({ detail: "boom", fieldErrors: {} });
  });

  it("turns a FastAPI issue list into per-field messages", () => {
    const parsed = parseErrorDetail({
      detail: [
        { loc: ["body", "condition"], msg: "Input should be 'good'", type: "literal_error" },
        { loc: ["body", "condition"], msg: "second", type: "x" },
        { loc: ["body", "sub_category_ids", 0], msg: "bad id", type: "x" },
      ],
    });
    expect(parsed.fieldErrors).toEqual({
      condition: "Input should be 'good'",
      sub_category_ids: "bad id",
    });
    expect(parsed.detail).toContain("condition: Input should be 'good'");
  });

  it("returns nulls for bodies without detail", () => {
    expect(parseErrorDetail({ other: 1 })).toEqual({ detail: null, fieldErrors: {} });
    expect(parseErrorDetail(null)).toEqual({ detail: null, fieldErrors: {} });
  });
});

describe("describeApiError", () => {
  it("translates the sub-category mismatch of adding an item", () => {
    const error = new ApiError(422, "", "El item no pertenece a la sub-categoría de esta colección");
    expect(describeApiError(error, t, "fallback")).toBe("errors.api.itemOutsideSubCategories");
  });

  it("translates the foreign catalog message", () => {
    const error = new ApiError(
      422,
      "",
      "El catálogo 'SNES' no pertenece a las sub-categorías de esta colección; x",
    );
    expect(describeApiError(error, t, "fallback")).toBe("errors.api.catalogOutsideSubCategories");
  });

  it("hides server internals behind a generic message for 5xx", () => {
    expect(describeApiError(new ApiError(500, "Internal Server Error", "trace"), t, "f")).toBe(
      "errors.api.server",
    );
  });

  it("lists the fields of a request-validation error", () => {
    const error = new ApiError(422, "", "condition: bad", { condition: "bad" });
    expect(describeApiError(error, t, "f")).toBe("errors.api.validationFields|condition: bad");
    expect(apiFieldErrors(error)).toEqual({ condition: "bad" });
  });

  it("falls back to the detail, then to the fallback", () => {
    expect(describeApiError(new ApiError(400, "", "Plain detail"), t, "f")).toBe("Plain detail");
    expect(describeApiError(new ApiError(400, "", ""), t, "f")).toBe("f");
    expect(describeApiError("weird", t, "f")).toBe("f");
  });
});

describe("collectionFormErrors", () => {
  it("places sub-category problems under the sub-categories", () => {
    const error = new ApiError(422, "", "Sub-category 'x' does not exist");
    expect(collectionFormErrors(error, t)).toEqual({ subCategory: "errors.api.subCategoryNotFound" });
  });

  it("places a duplicate name under the name", () => {
    const error = new ApiError(409, "", "An active collection named 'A' already exists");
    expect(collectionFormErrors(error, t)).toEqual({ name: "errors.api.duplicateName" });
  });

  it("shows anything else as a general message", () => {
    expect(collectionFormErrors(new ApiError(500, "", "x"), t)).toEqual({
      general: "errors.api.server",
    });
    expect(collectionFormErrors(null, t)).toEqual({});
  });
});
