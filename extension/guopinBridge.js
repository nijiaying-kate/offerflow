if (
  ["http://127.0.0.1:5173", "http://127.0.0.1:5174"].includes(
    location.origin,
  ) &&
  window === window.top
) {
  document.documentElement.dataset.guopin = "ready";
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
