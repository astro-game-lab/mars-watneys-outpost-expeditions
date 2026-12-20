// Count only arrivals that interact with the game. Link previews and
// passive page loads do not enter this metric; no visitor ID is needed.
(() => {
  if (new URLSearchParams(location.search).get("from") !== "award") return;
  const onInput = (event) => {
    if (!event.isTrusted || document.prerendering || document.visibilityState !== "visible") return;
    if (event.type === "keydown" && (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        ["Tab", "Shift", "Control", "Meta", "Alt", "Escape"].includes(event.key))) return;
    document.removeEventListener("click", onInput, true);
    document.removeEventListener("keydown", onInput, true);
    globalThis.ExpeditionsAnalytics?.recordAwardArrival();
  };
  document.addEventListener("click", onInput, true);
  document.addEventListener("keydown", onInput, true);
})();
