// Injected in an isolated world. Only the outlined MyPage star can be clicked.
export function interestStar(id, add) {
  if (location.origin !== "https://mypage.r-agent.com") return "unknown";
  const route=location.pathname.replace(/\/$/,"");
  let stars;
  if(route==="/job_search"){
    const cards=[...document.links].filter(a=>a.pathname.replace(/\/$/,"")==="/joboffers/"+id && a.innerText.includes("年収"));
    if(cards.length!==1) return "unknown";
    stars=[...cards[0].parentElement.querySelectorAll("button")].filter(b=>/^気になる/.test(b.getAttribute("aria-label")||"") && b.getClientRects().length);
  }else{
    if(route!=="/joboffers/"+id || !document.body.innerText.includes("仕事内容"))return "unknown";
    if(/応募済み|応募依頼済み|受付終了|募集終了|掲載終了/.test(document.body.innerText.split("仕事内容")[0]))return "unavailable";
    stars=[...document.querySelectorAll("button")].filter(b=>b.getClientRects().length && !b.innerText.trim() &&
      b.querySelector('svg[class*="_iconSvg"][viewBox="0 0 24 24"] path') &&
      (b.classList.contains("_1kKWIq_button") || b.getAttribute("aria-label")==="気になる"));
  }
  if(!stars.length)return "unknown";
  const star=stars[0];
  if(stars.some(b=>b.disabled || b.getAttribute("aria-disabled")==="true" || !b.querySelector("svg path")))return "unknown";
  if(stars.length!==1){
    // Detail pages may repeat the same job's star in a sticky toolbar.
    if(route==="/job_search" || stars.length!==2 || !stars.every(b=>b.closest?.("button")===b && b.classList.contains("_1kKWIq_button") && b.querySelector("svg path").getAttribute("d")===star.querySelector("svg path").getAttribute("d") && b.getAttribute("aria-pressed")===star.getAttribute("aria-pressed")))return "unknown";
  }
  const path = star.querySelector("svg path").getAttribute("d") || "";
  const pressed = star.getAttribute("aria-pressed");
  if (
    pressed === "true" ||
    /登録済|解除|気になる済/.test(star.getAttribute("aria-label") || "")
  )
    return "saved";
  if (!path.startsWith("M14.1971 9.38701L12.0005 4.70703")) {
    // The filled star uses the outer contour only.
    return (path.startsWith("M12.9057 1.92862") || path.startsWith("M8.44676 7.57114")) && !path.includes("M14.1971")
      ? "saved"
      : "unknown";
  }
  if (!add) return "empty";
  star.click();
  return "clicked";
}
