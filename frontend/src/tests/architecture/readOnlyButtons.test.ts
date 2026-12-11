/**
 * Architecture guard: every <button>/<Button> that looks like a write action must be
 * protected for read-only (viewer) accounts: `requiresWrite`, a `disabled` expression that
 * uses canWrite/readOnly, an enclosing `canWrite &&` / ternary, or an explicit allowlist entry.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "..");
const WRITE_WORDS =
  /\b(add|create|new|edit|delete|remove|save|import|load|lend|schedule|restore|apply|merge|mark|got|sighting|upload|rename|assign|favorite|favourite|update|generate|revoke|reset|wipe|purge|sync|run)/i;
const GUARD = /canWrite|readOnly|requiresWrite|isViewer|!canEdit/;
/** Files whose buttons are intentionally available to viewers (own password, exports, read probes). */
const ALLOWED_FILES = [
  /ChangePassword/i,
  /priceWatch\/ReadingTester/, // read-only probe
  /items\/ImageGallery/, // lightbox opener; writes there are guarded by canWrite
  /MyAccount/i,
  /AccountTab/i,
  /LoginPage/,
  /Export/i,
  /ui\/(Modal|Dialog|ConfirmDialog|ErrorBoundary|Toast)/,
  /components\/ui\/shadcn\//,
  /components\/ui\/Button\.tsx/,
  /components\/ui\/LanguageMultiSelect/, // form control: chips are disabled with its fieldset
  /components\/auth\//,
  /components\/layout\//,
  /components\/motion\//,
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) out.push(full);
  }
  return out;
}

function hasGuardedAncestor(node: ts.Node, text: string): boolean {
  for (let p: ts.Node | undefined = node.parent; p; p = p.parent) {
    if (ts.isBinaryExpression(p) || ts.isConditionalExpression(p)) {
      if (GUARD.test(text.slice(p.getStart(), p.getStart() + 60))) return true;
    }
    if (ts.isFunctionDeclaration(p)) break;
  }
  return false;
}

function inspect(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const element = ts.isJsxElement(node) ? node : undefined;
    const opening = element?.openingElement ?? (ts.isJsxSelfClosingElement(node) ? node : undefined);
    const tag = opening?.tagName.getText(sf);
    if (opening && (tag === "button" || tag === "Button")) {
      const attrs = opening.attributes.getText(sf);
      const body = element ? element.children.map((c) => c.getText(sf)).join(" ") : "";
      const aria = opening.attributes.properties
        .filter((a) => ts.isJsxAttribute(a) && /^aria-label$|^title$/.test(a.name.getText(sf)))
        .map((a) => a.getText(sf))
        .join(" ");
      const label = `${aria} ${body}`;
      if (/aria-pressed|aria-expanded|aria-selected|common\.cancel|noKeep/.test(attrs + body)) {
        ts.forEachChild(node, visit);
        return;
      }
      const isSubmitOnly = /type=["']submit["']/.test(attrs) && !/onClick/.test(attrs);
      const looksWrite = WRITE_WORDS.test(label);
      const guarded = GUARD.test(attrs) || hasGuardedAncestor(node, text);
      if (looksWrite && !guarded && !isSubmitOnly) {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
        found.push(`${relative(SRC, file)}:${line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("read-only architecture", () => {
  it("has no unprotected write-looking buttons", () => {
    const offenders = walk(SRC)
      .filter((f) => !ALLOWED_FILES.some((re) => re.test(f)))
      .flatMap(inspect);
    expect(offenders).toEqual([]);
  });
});
