import { execFileSync, spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/configure-analytics.mjs", import.meta.url));
const marker = '<meta name="expeditions-analytics-endpoint" content="">';
const raw = '<!doctype html><head>' + marker + '</head>';
const valid = "https://collector.example.test/events";

function fixture(t, html = raw) {
  const temp = mkdtempSync(join(tmpdir(), "exp-stage-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const target = join(temp, "index.html");
  writeFileSync(target, html);
  return target;
}

test("deployment inserts only its HTTPS endpoint into the staged HTML", (t) => {
  const target = fixture(t);
  execFileSync(process.execPath, [script, target], { env: { EXPEDITIONS_ANALYTICS_ENDPOINT: valid } });
  assert.equal(readFileSync(target, "utf8"), raw.replace('content=""', `content="${valid}"`));
});
test("deployment leaves tracking off when the variable is unset or blank", (t) => {
  const target = fixture(t);
  for (const env of [{}, { EXPEDITIONS_ANALYTICS_ENDPOINT: "" }, { EXPEDITIONS_ANALYTICS_ENDPOINT: " " }]) {
    const r = spawnSync(process.execPath, [script, target], { env });
    assert.equal(r.status, 0);
    assert.equal(readFileSync(target, "utf8"), raw);
  }
});
test("deployment refuses malformed endpoint configuration without altering HTML", (t) => {
  const target = fixture(t);
  for (const value of ["http://collector.example.test/events", valid + "?p=1",
    "https://name@collector.example.test/events", "https://collector.example.test/not-events"]) {
    const env = { EXPEDITIONS_ANALYTICS_ENDPOINT: value };
    const r = spawnSync(process.execPath, [script, target], { env });
    assert.notEqual(r.status, 0, value);
    assert.equal(readFileSync(target, "utf8"), raw);
  }
});
test("deployment refuses missing or duplicate template fields", (t) => {
  for (const html of ["<head></head>", raw + marker]) {
    const target = fixture(t, html);
    const r = spawnSync(process.execPath, [script, target], { env: { EXPEDITIONS_ANALYTICS_ENDPOINT: valid } });
    assert.notEqual(r.status, 0);
    assert.equal(readFileSync(target, "utf8"), html);
  }
});
