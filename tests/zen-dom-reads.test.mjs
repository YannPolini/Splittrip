import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { guardReactDomReads } from "../scripts/guard-react-dom-reads.ts";

const require = createRequire(import.meta.url);
const dom = dirname(require.resolve("react-dom/package.json"));

function rendererFunction(source, name) {
  const match = new RegExp("^([ ]*)function " + name + "\\(", "m").exec(source);
  assert.ok(match, "Review the browser guard after upgrading React DOM: missing " + name);
  const close = "\n" + match[1] + "}";
  const end = source.indexOf(close, match.index);
  assert.notEqual(end, -1);
  return source.slice(match.index, end + close.length);
}

for (const mode of ["development", "production"]) {
  test("React " + mode + " handles private browser targets and siblings", () => {
    const source = readFileSync(join(dom, "cjs", "react-dom-client." + mode + ".js"), "utf8").replaceAll("\r\n", "\n");
    const helpers = ["getEventTarget", "getParentHydrationBoundary"].map(name => rendererFunction(source, name)).join("\n");
    const patched = guardReactDomReads().transform.handler(helpers);
    assert.ok(patched);
    class Input {}
    const window = {};
    const [target, boundary] = runInNewContext(patched + "\n[getEventTarget, getParentHydrationBoundary]", {
      window, HTMLInputElement: Input, HTMLTextAreaElement: class {}, HTMLSelectElement: class {},
    });

    const field = new Input();
    const privateTarget = { get correspondingUseElement() { throw new Error('Permission denied to access property "correspondingUseElement"'); } };
    assert.equal(target({ target: privateTarget, composedPath: () => [privateTarget, field] }), field);
    assert.equal(target({ target: privateTarget, composedPath: () => [privateTarget] }), window);
    assert.equal(target({ target: { nodeType: 3, parentNode: field } }), field);
    assert.equal(target({ target: { correspondingUseElement: field } }), field);
    assert.equal(boundary({ previousSibling: { get nodeType() { throw new DOMException("Private node", "SecurityError"); } } }), null);

    const unrelated = new Error("Unexpected DOM failure");
    assert.throws(() => target({ get target() { throw unrelated; } }), error => error === unrelated);
    assert.throws(() => boundary({ get previousSibling() { throw unrelated; } }), error => error === unrelated);
  });
}
