// Configure only the staged HTML. The source checkout stays unchanged.
import { readFileSync, writeFileSync } from "node:fs";

const name = "EXPEDITIONS_ANALYTICS_ENDPOINT";
const endpoint = process.env[name]?.trim();
const stage = process.argv[2];
const marker = '<meta name="expeditions-analytics-endpoint" content="">';

if (!stage) throw new Error("Pass the staged index.html path");
if (!endpoint) {
  console.log(`${name} is unset; award-share analytics are off.`);
  process.exit(0);
}
const url = new URL(endpoint);
if (endpoint !== `https://${url.hostname}/events` || !/^[a-z\d.-]+$/i.test(url.hostname)) {
  throw new Error(`${name} must be a plain HTTPS /events URL`);
}
const html = readFileSync(stage, "utf8");
if (html.split(marker).length !== 2) throw new Error("Expected one blank analytics endpoint field");
writeFileSync(stage, html.replace(marker, `<meta name="expeditions-analytics-endpoint" content="${endpoint}">`));
