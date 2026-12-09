import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/index.css", "utf8");

describe("index.css form controls", () => {
  it("does not reset min-width on selects (it overrides min-w-* utilities)", () => {
    const rule = css.slice(css.indexOf("select.hoard-select:not([multiple])"));
    expect(rule.slice(0, rule.indexOf("}"))).not.toMatch(/min-width/);
  });

  it("paints unchecked checkboxes and radios with theme tokens", () => {
    expect(css).toMatch(/\[type="checkbox"\]:not\(:checked\)[\s\S]*?background-color: var\(--color-surface\)/);
    expect(css).toMatch(/border-color: var\(--color-border-strong\)/);
  });

  it("gives native date inputs a minimum width that never exceeds their container", () => {
    expect(css).toMatch(/input\[type="date"\][\s\S]*?min-width: min\(11rem, 100%\)/);
  });
});

describe("index.css touch targets", () => {
  it("applies the 44px targets on coarse pointers and on phone widths", () => {
    expect(css).toContain("@media (pointer: coarse), (max-width: 639.98px)");
    expect(css).toMatch(/:where\(input\[type="file"\]\) \{\s*min-height: 2\.75rem;/);
  });
});
