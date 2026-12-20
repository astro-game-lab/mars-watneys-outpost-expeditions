import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../js/award-arrival.js", import.meta.url), "utf8");
function mount(search, analytics = true) {
  let count = 0;
  const listeners = new Map();
  const document = {
    visibilityState: "visible", prerendering: false,
    addEventListener(type, fn, capture) {
      assert.equal(capture, true);
      listeners.set(type, fn);
    },
    removeEventListener(type, fn, capture) {
      assert.equal(capture, true);
      assert.equal(listeners.get(type), fn);
      listeners.delete(type);
    },
  };
  vm.runInNewContext(code, {
    URLSearchParams, location: {search}, document,
    ExpeditionsAnalytics: analytics ? { recordAwardArrival() { count++; } } : undefined,
  });
  return { document, count: () => count, fire: (type, detail = {}) => listeners.get(type)?.({type, isTrusted: true, ...detail}) };
}
test("only one trusted, visible interaction records a tagged visit", () => {
  for (const query of ["", "?from=direct", "?other=award"]) {
    const untagged = mount(query);
    untagged.fire("click");
    assert.equal(untagged.count(), 0);
  }
  const arrival = mount("?from=award");
  assert.equal(arrival.count(), 0);
  arrival.fire("click",{isTrusted:false});
  arrival.document.visibilityState = "hidden";
  arrival.fire("click");
  arrival.document.visibilityState = "visible";
  arrival.document.prerendering = true;
  arrival.fire("click");
  arrival.document.prerendering = false;
  arrival.fire("keydown",{key:"Tab"});
  arrival.fire("keydown",{key:"Enter",repeat:true});
  assert.equal(arrival.count(), 0);
  arrival.fire("keydown",{key:"Enter"});
  arrival.fire("click");
  assert.equal(arrival.count(), 1);
});
test("award attribution never depends on an analytics service being configured", () => {
  assert.doesNotThrow(() => mount("?from=award", false).fire("click"));
});
