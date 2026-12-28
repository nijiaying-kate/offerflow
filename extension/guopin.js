import { readGuopin } from "./guopinRead.js";
async function collect() {
  const tabs = await chrome.tabs.query({ url: "https://*.iguopin.com/*" });
  const rows = [],
    failed = [];
  for (const tab of tabs) {
    try {
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: readGuopin,
      });
      if (frame.result) rows.push(frame.result);
      else failed.push(tab.id);
    } catch {
      failed.push(tab.id);
    }
  }
  return { rows, failed: failed.length };
}
export function connectGuopin() {
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (
      msg.type !== "guopin-read" ||
      !/^http:\/\/127\.0\.0\.1:517[34]\//.test(sender.url)
    )
      return;
    collect().then(reply, () => reply(null));
    return true;
  });
}
