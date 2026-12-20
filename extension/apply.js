// Injected only by the interactive port. Never retry a click.
export function clickApplication(id, description, phase = "start") {
  if (
    location.origin !== "https://mypage.r-agent.com" ||
    location.pathname.replace(/\/$/, "") !== "/joboffers/" + id
  )
    return false;
  const lines = document.body.innerText
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const start = lines.indexOf("仕事内容");
  if (
    start < 0 ||
    !description ||
    !lines.slice(start).join("\n").startsWith(description) ||
    /受付終了|募集終了|掲載終了|応募済み|応募依頼済み/.test(
      lines.slice(0, start).join(""),
    )
  )
    return false;
  const visible = (b) =>
    b.getClientRects().length &&
    !b.disabled &&
    b.getAttribute("aria-disabled") !== "true";
  const dialogs = [
    ...document.querySelectorAll("dialog[open],[role=dialog]"),
  ].filter(visible);
  if (dialogs.length) {
    if (dialogs.length !== 1) return false;
    const dialog = dialogs[0];
    const consent =
      "利用規約・リクルートID規約・Indeed利用規約・プライバシーポリシー・応募企業に対するご登録情報の提供についてに同意して応募しますか？";
    if (
      !dialog.innerText.replace(/\s/g, "").includes(consent) ||
      !dialog.innerText.includes("キャンセル") ||
      /別の求人|まとめて|一括|同時応募|追加応募/.test(dialog.innerText) ||
      dialog.querySelector(
        "input:not([type=hidden]),textarea,select,[contenteditable=true],[role=checkbox]",
      )
    )
      return false;
    const submit = [...dialog.querySelectorAll("button")].filter(
      (b) => visible(b) && b.innerText.trim() === "応募する",
    );
    if (submit.length !== 1) return false;
    submit[0].click();
    return "submitted";
  }
  if (phase === "confirm") return "waiting";
  // The main JD repeats this same two-tap opener at several scroll positions.
  const buttons = [...document.querySelectorAll("main button")].filter(
    (b) => visible(b) && !b.closest("dialog,[role=dialog],article a[href]"),
  );
  const open = buttons.find(
    (b) =>
      b.innerText.normalize("NFKC").replace(/\s/g, "") ===
      "2タップで完了!応募する",
  );
  if (open) {
    open.click();
    return "opened";
  }
  const plain = buttons.filter((b) => b.innerText.trim() === "応募する");
  if (plain.length !== 1) return false;
  plain[0].click();
  return "opened";
}
