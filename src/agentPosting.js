import { offerId } from "./mypage";

export function findPosting(rows, link) {
  const id = offerId(link);
  return (
    rows.find((j) => j.job_link === link) ||
    (id
      ? rows.find(
          (j) => j.r_agent?.platform_id === id || offerId(j.job_link) === id,
        )
      : undefined)
  );
}
export function agentPosting(id) {
  return new Promise((resolve, reject) => {
    const errors = {
      offline:
        "请在 Chrome 启用或重新加载 OfferBloom 扩展，再刷新此页。也可从已登录的岗位页复制正文。",
      busy: "扩展正在处理其他任务，请稍后重试。",
      login: "请先在当前 Chrome 登录 R-Agent，然后重试。",
      unavailable: "R-Agent 未返回完整岗位，请检查登录状态或岗位是否已下架。",
      closed: "R-Agent 显示岗位已结束。",
    };
    const finish = (result) => {
      window.removeEventListener("offerflow-role-result", receive);
      clearTimeout(timer);
      if (result.error || !result.description?.trim())
        return reject(Error(errors[result.error] || errors.unavailable));
      resolve({
        company: result.company || "",
        role: result.title || "",
        jd: result.description,
        submitted: result.observed === "requested",
      });
    };
    const receive = (e) => {
      if (e.detail?.id === id) finish(e.detail);
    };
    const timer = setTimeout(() => finish({ error: "unavailable" }), 28000);
    window.addEventListener("offerflow-role-result", receive);
    if (document.documentElement.dataset.offerflowRole !== "read-v1")
      return finish({ error: "offline" });
    window.dispatchEvent(
      new CustomEvent("offerflow-role-read", { detail: id }),
    );
  });
}
