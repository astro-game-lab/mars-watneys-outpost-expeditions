import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../analytics-worker/worker.mjs";

const game = "https://astro-game-lab.github.io";
const base = "https://collector.example";
function run(payload, {origin = game, method = "POST", type = "text/plain;charset=UTF-8", path = "/events", extra = {}, raw = false, fail = false} = {}) {
  const recorded = [];
  const req = new Request(base + path, {
    method, headers: { Origin: origin, "Content-Type": type, ...extra },
    ...(method === "GET" ? {} : { body: raw ? payload : JSON.stringify(payload) }),
  });
  return worker.fetch(req, {EXPEDITIONS_EVENTS: {writeDataPoint(point) {
    if (fail) throw Error("offline");
    recorded.push(point);
  }}}).then((response) => ({ response, recorded }));
}

test("records exactly the allowlisted aggregate event and acknowledges with CORS", async () => {
  for (const [event,channel] of [["win"], ["award_arrival"], ["share_attempt", "x"]]) {
    const { response, recorded } = await run(channel ? {event,channel} : {event});
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), game);
    assert.deepEqual(recorded, [{ indexes: ["expeditions"], blobs: [event,channel || ""], doubles: [1] }]);
  }
});

test("rejects nonmatching origins, paths, methods and uploaded identifiers", async () => {
  for (const [payload, options, status] of [
    [{event:"win"}, {origin:"https://example.invalid"}, 403],
    [{event:"win"}, {method:"GET"}, 405],
    [{event:"win"}, {path:"/events?id=hidden"}, 404],
    [{event:"win"}, {type:"application/json"}, 415],
    [{event:"win",score:123}, {}, 400],
    [{event:"win",channel:"x"}, {}, 400],
    [{event:"share_attempt",channel:"copy"}, {}, 400],
    [{event:"share_attempt"}, {}, 400],
    [{event:"post_completed"}, {}, 400],
    ["x".repeat(200), {raw:true}, 400],
    ["{", {raw:true}, 400],
  ]) {
    const { response, recorded } = await run(payload, options);
    assert.equal(response.status, status);
    assert.deepEqual(recorded, []);
  }
});
test("respects browser opt-out and does not acknowledge a failed write", async () => {
  for (const h of [{"Sec-GPC":"1"}, {DNT:"1"}]) {
    const { response, recorded } = await run({event:"win"}, {extra:h});
    assert.equal(response.status, 204);
    assert.deepEqual(recorded, []);
  }
  assert.equal((await run({event:"win"}, {fail:true})).response.status, 503);
});
