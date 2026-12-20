import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../js/award-arrival.js", import.meta.url), "utf8");
function mount(search, analytics = true) {
  let count = 0, originalCount = 0;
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
    ExpeditionsAnalytics: analytics ? {
      recordAwardArrival() { count++; },
      recordOriginalWinArrival() { originalCount++; },
    } : undefined,
  });
  return { document, count: () => count, originalCount: () => originalCount, fire: (type, detail = {}) => listeners.get(type)?.({type, isTrusted: true, ...detail}) };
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

test("only the exact original win-screen tag counts a trusted engaged visit", () => {
  for (const query of ["?from=original-win&extra=1", "?from=original-win&from=original-win", "?from=original-win2"]) {
    const ignored = mount(query);
    ignored.fire("click");
    assert.equal(ignored.originalCount(), 0);
  }
  const visit = mount("?from=original-win");
  visit.fire("click", {isTrusted: false});
  visit.document.visibilityState = "hidden";
  visit.fire("click");
  visit.document.visibilityState = "visible";
  visit.document.prerendering = true;
  visit.fire("click");
  visit.document.prerendering = false;
  assert.equal(visit.originalCount(), 0);
  visit.fire("keydown", {key: "Enter"});
  visit.fire("click");
  assert.equal(visit.originalCount(), 1);
  assert.equal(visit.count(), 0);
});
