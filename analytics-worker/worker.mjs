const gameOrigin = "https://astro-game-lab.github.io";
const events = new Set(["win", "share_attempt", "award_arrival"]);
const channels = new Set(["x", "facebook", "bluesky", "reddit", "system"]);
const maxBytes = 160;

async function readSmallBody(request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > maxBytes) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let value = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return JSON.parse(value + decoder.decode());
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      value += decoder.decode(chunk.value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin" });
    if (origin === gameOrigin) headers.set("Access-Control-Allow-Origin", gameOrigin);
    const respond = (status) => new Response(null, { status, headers });
    const url = new URL(request.url);
    if (url.pathname !== "/events" || url.search) return respond(404);
    if (origin !== gameOrigin) return respond(403);
    if (request.method !== "POST") return respond(405);
    if (!/^text\/plain(?:\s*;|\s*$)/i.test(request.headers.get("Content-Type") || "")) return respond(415);
    if (request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1") return respond(204);

    const payload = await readSmallBody(request);
    if (!payload || typeof payload !== "object" || !events.has(payload.event)) return respond(400);
    const expectsChannel = payload.event === "share_attempt";
    if (Object.keys(payload).length !== (expectsChannel ? 2 : 1) ||
        (expectsChannel && !channels.has(payload.channel))) return respond(400);

    // A static index and allowlisted dimensions only; no request logging or identifiers.
    // An Origin restriction is not authentication; treat counts as directional.
    try {
      env.EXPEDITIONS_EVENTS.writeDataPoint({
        indexes: ["expeditions"],
        blobs: [payload.event, expectsChannel ? payload.channel : ""],
        doubles: [1],
      });
    } catch {
      return respond(503);
    }
    return respond(204);
  },
};
