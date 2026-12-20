// Aggregate audience measurement, opt-in for the canonical GitHub Pages game.
// Only fixed event names and the first sharing channel leave the browser.
globalThis.ExpeditionsAnalytics = (() => {
  const origin = "https://astro-game-lab.github.io";
  const path = "/mars-watneys-outpost-expeditions/";
  const channels = new Set(["x", "facebook", "bluesky", "reddit", "system"]);
  const flags = new Set();
  const pending = new Map();
  const endpoint = (() => {
    if (globalThis.top !== globalThis || location.origin !== origin || location.pathname !== path ||
        navigator.globalPrivacyControl === true || navigator.doNotTrack === "1") return null;
    const setting = document.querySelector('meta[name="expeditions-analytics-endpoint"]')?.content?.trim();
    if (!setting) return null;
    try {
      const url = new URL(setting);
      return url.protocol === "https:" && url.pathname === "/events" && !url.username && !url.password &&
        !url.search && !url.hash ? url.href : null;
    } catch {
      return null;
    }
  })();

  const storageKey = (flag) => `expeditions-analytics-v1:${flag}`;
  function seen(flag, perTab) {
    if (flags.has(flag)) return true;
    if (!perTab) return false;
    try {
      return sessionStorage.getItem(storageKey(flag)) === "1";
    } catch {
      return false;
    }
  }

  function mark(flag, perTab) {
    flags.add(flag);
    if (perTab) {
      try {
        sessionStorage.setItem(storageKey(flag), "1");
      } catch {
        // If storage is blocked, only de-duplicate within this document.
      }
    }
  }

  async function send(payload) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        keepalive: true,
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  function trackOnce(flag, payload, { perTab = true, before } = {}) {
    if (!endpoint) return Promise.resolve(false);
    if (seen(flag, perTab)) return Promise.resolve(true);
    if (pending.has(flag)) return pending.get(flag);

    const request = (async () => {
      if (before && !await before()) return false;
      if (!await send(payload)) return false;
      mark(flag, perTab);
      return true;
    })().finally(() => pending.delete(flag));
    pending.set(flag, request);
    return request;
  }

  const recordWin = () => trackOnce("win", { event: "win" });
  function recordShareAttempt(channel) {
    if (!channels.has(channel)) return Promise.resolve(false);
    // Never count a share unless this tab has counted a win successfully.
    return trackOnce("share_attempt", { event: "share_attempt", channel }, { before: recordWin });
  }
  const recordAwardArrival = () => trackOnce(
    "award_arrival", { event: "award_arrival" }, { perTab: false }
  );
  const recordOriginalWinArrival = () => trackOnce(
    "original_win_arrival", { event: "original_win_arrival" }, { perTab: false }
  );
  return Object.freeze({ recordWin, recordShareAttempt, recordAwardArrival, recordOriginalWinArrival });
})();
