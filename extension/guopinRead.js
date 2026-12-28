// Serialized by chrome.scripting. Keep dependencies inside this function.
export function readGuopin() {
  if (
    !/(^|\.)iguopin\.com$/.test(location.hostname) ||
    location.protocol !== "https:"
  )
    return;
  if (
    location.hostname === "c.iguopin.com" ||
    /resume|profile/.test(location.pathname)
  )
    return;
  const text = document.body.innerText;
  const pick = (s) =>
    document.querySelector(s)?.innerText?.trim().split("\n")[0] || "";
  let data;
  for (const el of document.querySelectorAll(
    'script[type="application/ld+json"]',
  )) {
    try {
      const obj = JSON.parse(el.textContent);
      data = [obj].flat().find((x) => x?.["@type"] === "JobPosting");
      if (data) break;
    } catch {}
  }
  const desc = text.match(
    /(?:职位介绍|岗位职责|职位描述|职位详情|工作职责|岗位描述)[：:\s]*([\s\S]{1,4000})/,
  )?.[1];
  if (!data && !(desc && /投递|应聘|申请职位|立即申请/.test(text))) return;
  const date =
    data?.validThrough ||
    text.match(
      /(?:截止时间|截止日期|报名截止|投递截止|有效期至)[：:\s]*([\d年月.\/-]+)/,
    )?.[1] ||
    "";
  const parts = String(date).match(/(20\d\d)\D(\d{1,2})\D(\d{1,2})/);
  const url = new URL(location.href);
  for (const k of [...url.searchParams.keys()])
    if (/^(utm_|token|session|from$|share|access_token)/i.test(k))
      url.searchParams.delete(k);
  const nature = text
    .split(/职位介绍|岗位职责|职位描述/)[0]
    .match(
      /(?:单位性质[：:\s]*|用人单位自主招聘|^)(央企|国企|国有企业|民营企业|外资企业|事业单位)/m,
    )?.[1];
  const major = text.match(/专业要求[：:\s]*([^\n]{1,160})/)?.[1];
  return {
    job_link: url.href,
    role:
      data?.title ||
      pick(".job-name,.job-title,.position-name,h1") ||
      document.title.split(/[-_|]/)[0],
    company:
      data?.hiringOrganization?.name ||
      pick(".company-name,.company-title,.com-name") ||
      text.match(/^([^\n]{2,50}(?:有限公司|研究院|研究所|集团))\s*$/m)?.[1] ||
      "",
    location:
      data?.jobLocation?.address?.addressLocality ||
      text.match(/工作地点[：:\s]*([^\n]{1,50})/)?.[1] ||
      "",
    deadline: parts
      ? parts
          .slice(1)
          .map((x) => x.padStart(2, "0"))
          .join("-")
      : "",
    notes: [
      nature && "单位性质：" + nature,
      major && "专业要求：" + major,
      desc?.split(/相似职位|推荐职位|其他职位|立即投递|公司介绍/)[0].trim() ||
        "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
