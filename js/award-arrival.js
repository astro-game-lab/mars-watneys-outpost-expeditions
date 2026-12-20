// Count only tagged arrivals that interact with the game. Link previews and
// passive page loads do not enter this metric; no visitor ID is needed.
(() => {
  const search = location.search;
  const method = search === "?from=original-win" ? "recordOriginalWinArrival" :
    new URLSearchParams(search).get("from") === "award" ? "recordAwardArrival" : null;
  if (!method) return;
  const onInput = (event) => {
    if (!event.isTrusted || document.prerendering || document.visibilityState !== "visible") return;
    if (event.type === "keydown" && (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        ["Tab", "Shift", "Control", "Meta", "Alt", "Escape"].includes(event.key))) return;
    document.removeEventListener("click", onInput, true);
    document.removeEventListener("keydown", onInput, true);
    globalThis.ExpeditionsAnalytics?.[method]?.();
  };
  document.addEventListener("click", onInput, true);
  document.addEventListener("keydown", onInput, true);
})();
