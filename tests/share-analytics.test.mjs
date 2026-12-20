import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../js/share-analytics.js", import.meta.url), "utf8");
const base = "https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/";
function mount({url = base, storage = new Map(), endpoint = "https://collector.example/events", navigator = {}, embedded = false, ok = () => true} = {}) {
  const requests = [];
  const context = vm.createContext({
    URL, location:new URL(url), navigator,
    document:{querySelector: () => ({content:endpoint})},
    get sessionStorage() {
      if (!storage) throw Error("Storage is blocked");
      return {getItem: (key) => storage.get(key), setItem: (key,value) => storage.set(key,value)};
    },
    async fetch(target, options) {
      const body = JSON.parse(options.body);
      requests.push({target, body, credentials:options.credentials, referrerPolicy:options.referrerPolicy});
      return {ok:ok(body.event)};
    },
  });
  vm.runInContext(embedded ? "globalThis.top = {}" : "globalThis.top = globalThis", context);
  vm.runInContext(code, context);
  return {api:context.ExpeditionsAnalytics,requests,storage};
}

test("one recorded win and one first shared channel per tab, with credentialless fixed payloads", async () => {
  const {api, requests, storage} = mount();
  await Promise.all([api.recordWin(),api.recordWin(),api.recordShareAttempt("facebook"),api.recordShareAttempt("x")]);
  await api.recordShareAttempt("reddit");
  assert.deepEqual(requests.map(r=>r.body), [{event:"win"},{event:"share_attempt",channel:"facebook"}]);
  assert.ok(requests.every(r=>r.target==="https://collector.example/events" && r.credentials==="omit" && r.referrerPolicy==="no-referrer"));
  const reloaded = mount({storage});
  await reloaded.api.recordWin();
  await reloaded.api.recordShareAttempt("reddit");
  assert.deepEqual(reloaded.requests, []);
});

test("no numerator without a successful denominator; copy and downloads are not share attempts", async () => {
  const {api,requests}=mount({ok:event=>event!=="win"});
  await api.recordShareAttempt("copy");
  await api.recordShareAttempt("save");
  await api.recordShareAttempt("reddit");
  assert.deepEqual(requests.map(r=>r.body), [{event:"win"}]);
});

test("award arrivals are recorded once per document, including when tab storage is blocked", async () => {
  const s=mount({storage:null});
  await Promise.all([s.api.recordAwardArrival(),s.api.recordAwardArrival()]);
  await s.api.recordAwardArrival();
  assert.deepEqual(s.requests.map(r=>r.body), [{event:"award_arrival"}]);
});

test("no events for the wrong game, embeds, disabled config, or privacy opt-out", async () => {
  for(const config of [
    {url:base.replace("-expeditions","")},
    {url:"https://example.itch.io/game/"},
    {embedded:true},
    {endpoint:""},
    {endpoint:"http://collector.example/events"},
    {endpoint:"https://collector.example/wrong"},
    {navigator:{globalPrivacyControl:true}},
    {navigator:{doNotTrack:"1"}},
  ]) {
    const {api,requests}=mount(config);
    await api.recordWin();
    await api.recordShareAttempt("system");
    await api.recordAwardArrival();
    await api.recordOriginalWinArrival();
    assert.deepEqual(requests,[]);
  }
});

test("the original win placement records at most one dedicated event per document", async () => {
  const { api, requests } = mount();
  await Promise.all([api.recordOriginalWinArrival(), api.recordOriginalWinArrival()]);
  await api.recordOriginalWinArrival();
  assert.deepEqual(requests.map(r => r.body), [{ event: "original_win_arrival" }]);
});
test("an older collector rejecting the new event does not affect existing sharing counters", async () => {
  const { api, requests } = mount({ ok: event => event !== "original_win_arrival" });
  assert.equal(await api.recordOriginalWinArrival(), false);
  assert.equal(await api.recordAwardArrival(), true);
  assert.equal(await api.recordWin(), true);
  assert.deepEqual(requests.map(r => r.body.event), ["original_win_arrival", "award_arrival", "win"]);
});
