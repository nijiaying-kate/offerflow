if (
  ["http://127.0.0.1:5173", "http://127.0.0.1:5174"].includes(
    location.origin,
  ) &&
  window === window.top
) {
  document.documentElement.dataset.guopin = "ready";
  document.documentElement.dataset.guopinBatch = "ready";
  let intent = 0;
  document.addEventListener("click", e => {
    if (e.isTrusted && e.target.closest?.(".gs footer button[data-prepare]"))
      intent = Date.now();
  }, true);
  window.addEventListener("guopin-batch-open", async ({ detail }) => {
    if (!intent || Date.now() - intent > 12000 || !detail) return;
    intent = 0;
    let count = 0;
    try {
      count = await chrome.runtime.sendMessage({type:"guopin-review", urls:detail.urls});
    } catch {}
    window.dispatchEvent(new CustomEvent("guopin-batch-result", { detail:{request:detail.request, count} }));
  });
  document.addEventListener(
    "click",
    async (e) => {
      if (!e.isTrusted || !e.target.closest?.("button[data-guopin]")) return;
      let detail;
      try {
        detail = await chrome.runtime.sendMessage({ type: "guopin-read" });
      } catch {}
      window.dispatchEvent(new CustomEvent("guopin-result", { detail }));
    },
    true,
  );
}
