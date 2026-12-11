import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import { ApiError, parseErrorDetail } from "../services/api";
import { apiFieldErrors, describeApiError, isOtherCategoryError } from "./apiErrors";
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
  const OTHER =
    "Este ítem es de otra categoría (Libros). Esta colección es de una sola categoría " +
    "(Videojuegos). Cambiá el tipo de la colección a multi-categoría o elegí otro ítem.";

  it("translates the other-category rejection and passes both category names", () => {
    const calls: Array<Record<string, unknown> | undefined> = [];
    const spy = ((key: string, opts?: Record<string, unknown>) => {
      calls.push(opts);
      return key;
    }) as unknown as TFunction;
    expect(describeApiError(new ApiError(422, "", OTHER), spy, "fallback")).toBe(
      "errors.api.itemOtherCategory",
    );
    expect(calls[0]).toEqual({ item: "Libros", collection: "Videojuegos" });
  });

  it("recognises the other-category error only for 422 with that message", () => {
    expect(isOtherCategoryError(new ApiError(422, "", OTHER))).toBe(true);
    expect(isOtherCategoryError(new ApiError(422, "", "otra cosa"))).toBe(false);
    expect(isOtherCategoryError(new Error(OTHER))).toBe(false);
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

describe("describeApiError never returns an empty message", () => {
  const FALLBACK = "No se pudo guardar";

  it("formats a real FastAPI 422 issue list by field", () => {
    const body = {
      detail: [
        {
          type: "value_error",
          loc: ["body", "region"],
          msg: "Value error, 'ZZ-BAD' is not a valid region",
          input: "ZZ-BAD",
        },
      ],
    };
    const parsed = parseErrorDetail(body);
    const error = new ApiError(422, "Unprocessable Entity", parsed.detail ?? "", parsed.fieldErrors);
    const text = describeApiError(error, t, FALLBACK);
    expect(text).toContain("region");
    expect(text).toContain("not a valid region");
    expect(text).not.toContain("Value error");
  });

  it("uses the fallback for a 405 (Method Not Allowed)", () => {
    const error = new ApiError(405, "Method Not Allowed", "Method Not Allowed");
    expect(describeApiError(error, t, FALLBACK)).toBe(FALLBACK);
  });

  it("uses the translated server text for a 500", () => {
    const error = new ApiError(500, "Internal Server Error", "boom");
    expect(describeApiError(error, t, FALLBACK)).toBe("errors.api.server");
  });

  it("uses the fallback when detail is blank or the error has no message", () => {
    expect(describeApiError(new ApiError(422, "x", "  "), t, FALLBACK)).toBe(FALLBACK);
    expect(describeApiError(new Error(""), t, FALLBACK)).toBe(FALLBACK);
    expect(describeApiError(undefined, t, "")).toBe("errors.saveFailed");
  });
});
