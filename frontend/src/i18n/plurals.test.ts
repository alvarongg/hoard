import { readFileSync } from "node:fs";
import { join } from "node:path";
import i18next from "i18next";
import { describe, expect, it } from "vitest";

const LANGS = ["en", "es", "pt", "fr", "de"] as const;
const COUNT_KEYS = ["search.resultCount", "mySearch.count", "collections.itemCount", "maintenance.materials.count"];

function load(lang: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(__dirname, "..", "..", "public", "locales", lang, "translation.json"), "utf8"));
}

describe("count strings use i18next plurals", () => {
  it.each(LANGS)("%s renders singular for 1 and plural for 2", async (lang) => {
    const instance = i18next.createInstance();
    await instance.init({ lng: lang, resources: { [lang]: { translation: load(lang) } }, interpolation: { escapeValue: false } });
    for (const key of COUNT_KEYS) {
      const one = instance.t(key, { count: 1 });
      const many = instance.t(key, { count: 2 });
      expect(one, `${lang}:${key}`).not.toBe(many);
      expect(one).toMatch(/^1 /);
    }
  });

  it("en singular reads naturally", async () => {
    const instance = i18next.createInstance();
    await instance.init({ lng: "en", resources: { en: { translation: load("en") } } });
    expect(instance.t("search.resultCount", { count: 1 })).toBe("1 result found");
    expect(instance.t("mySearch.count", { count: 1 })).toBe("1 result");
  });
});
