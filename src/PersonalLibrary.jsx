import { useEffect, useMemo, useState } from "react";
import { gpTracks, gpFields } from "./guopinLibrary";
import {
  extraFields,
  fields,
  collectSuggestions,
  saveLibrary,
} from "./personalLibrary.js";

export default function PersonalLibrary({
  navigation,
  tab,
  items,
  resumes,
  library = [],
  mutate,
  notify,
}) {
  const [privateOpen, reveal] = useState(false);
  const [scope, setScope] = useState("");
  useEffect(() => reveal(false), [tab]);
  const [lang, language] = useState("zh"),
    [drafts, set] = useState({}),
    [busy, lock] = useState(false);
  const hidden = tab === "素材" || tab === "性格分析";
  const suggestions = useMemo(
    () => collectSuggestions(items, resumes),
    [items, resumes],
  );
  const review = tab === "集中确认";
  const custom = [
    ...new Set(
      [
        ...library.map((r) => r.key),
        ...Object.keys(drafts).map((id) => id.slice(3)),
      ].filter((k) => k.startsWith("custom:")),
    ),
  ];
  const cards = (scope ? gpFields(scope) : [
    ...fields,
    ...extraFields.filter(([k]) => library.some((r) => r.key === k)),
    ...custom.map((k) => [k, k.slice(7), null, "check"]),
  ]).map(([key, title, , kind]) => {
    const id = lang + ":" + key;
    const old = library.find((r) => r.key === key && r.lang === lang);
    const related = {
      topic: "research",
      results: "projects",
      career: "intent",
    };
    const choices = [...(suggestions.get(key) || [])];
    for (const r of library) {
      if (
        r.verified &&
        ((r.key === key && r.lang !== lang) ||
          (r.lang === lang && r.key === related[key])) &&
        !choices.some((x) => x.value === r.value)
      )
        choices.push({
          value: r.value,
          source:
            "已确认 · " +
            r.lang +
            " · " +
            fields.find((f) => f[0] === r.key)?.[1],
        });
    }
    for (const x of suggestions.get(related[key]) || [])
      if (!choices.some((y) => y.value === x.value)) choices.push(x);
    if (
      scope || old?.verified ||
      old?.source.startsWith("申请草稿") ||
      key.startsWith("private")
    )
      choices.length = 0;
    const initial =
      choices.length === 1 && !library.some((r) => r.key === key)
        ? choices[0]
        : null;
    const draft = drafts[id];
    const row = draft || old || initial || { value: "", source: "手动填写" };
    const check = kind === "check";
    const verified = !!old?.verified && !draft && !check;
    const pending =
      !verified &&
      (!!draft ||
        (!!old && !check) ||
        (!library.some((r) => r.key === key) && choices.length > 0));
    return {
      key,
      title,
      kind,
      id,
      old,
      choices,
      draft,
      row,
      check,
      verified,
      pending,
    };
  });
  const pending = cards.filter(c => c.pending && !c.key.startsWith("private")).length;
  const nav = navigation(pending);
  if (hidden) return nav;
  const visible = cards.filter(
    (c) =>
      (!c.key.startsWith("private") || (tab === "个人资料" && privateOpen)) &&
      (review ? c.pending : !!c.kind === (tab === "申请答案")),
  );
  function edit(c, patch) {
    set((d) => ({
      ...d,
      [c.id]: {
        ...c.row,
        ...patch,
        base: c.draft ? c.draft.base : c.old?.updated,
      },
    }));
  }
  const selected = cards.filter(
    (c) => c.draft?.selected && c.row.value.trim() && !c.check,
  );
  async function save(group, verify = false, remove = false) {
    if (
      remove &&
      !window.confirm("删除此语言保存的内容？原始素材和简历将保留。")
    )
      return;
    lock(true);
    try {
      const changes = group.map((c) => ({
        key: c.key,
        lang,
        value: remove ? "" : c.row.value.trim(),
        source: c.row.source,
        verified: verify,
      }));
      const base = group.map((c) => ({
        key: c.key,
        lang,
        updated: c.draft ? c.draft.base : c.old?.updated,
      }));
      await mutate((s) => saveLibrary(s, changes, base));
      set((d) => {
        const next = { ...d };
        group.forEach((c) => delete next[c.id]);
        return next;
      });
      notify(
        remove
          ? "已删除"
          : verify
            ? "已确认 " + group.length + " 项"
            : "已保存到本机",
      );
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  return (
    <>
    {nav}
    <section className="personal-library">
      <div className="personal-tabs">
        <select aria-label="资料适用范围" value={scope} disabled={busy}
          onChange={e => { reveal(false); setScope(e.target.value); }}>
          <option value="">通用</option>
          {Object.entries(gpTracks).map(([k,label]) =>
            <option key={k} value={k}>{label}</option>)}
        </select>
        {Object.entries({ zh: "中文", en: "English", ja: "日本語" }).map(
          ([k, label]) => (
            <button
              key={k}
              aria-pressed={lang === k}
              onClick={() => {
                reveal(false);
                language(k);
              }}
            >
              {label}
            </button>
          ),
        )}
        <span>
          待核对 {pending} 项 · 已确认{" "}
          {cards.filter((c) => c.verified).length} 项
        </span>
      </div>
      {scope ? <p>仅用于对应的国聘岗位。国聘共用项适用于四个方向，申请答案每次使用前需核对。</p> : <p>
        从 {items.length} 段素材和{" "}
        {resumes.filter((r) => r.resume_draft).length}{" "}
        份简历正文提取。请核对原文和保存语言，不自动翻译。未保存的编辑离开页面后会丢失。
      </p>}
      {!scope && tab === "个人资料" &&
        cards.some((c) => c.key.startsWith("private")) && (
          <button onClick={() => reveal(!privateOpen)}>
            {privateOpen
              ? "隐藏私人记录"
              : "显示私人记录（仅限本地，禁止自动填写）"}
          </button>
        )}
      {!scope && tab === "申请答案" && (
        <button
          disabled={busy}
          onClick={() => {
            const title = window
              .prompt("输入申请问题（请勿填写证件号码或密码）")
              ?.trim();
            if (!title) return;
            const key = "custom:" + title;
            const id = lang + ":" + key;
            if (
              drafts[id] ||
              library.some((r) => r.key === key && r.lang === lang)
            )
              return notify("此问题已存在");
            set((d) => ({ ...d, [id]: { value: "", source: "自定义问题" } }));
          }}
        >
          ＋ 添加自定义问题
        </button>
      )}
      {review && (
        <div className="personal-actions">
          <strong>只确认你勾选的内容</strong>
          <button
            disabled={busy || !selected.length}
            onClick={() => save(selected, true)}
          >
            确认所选（{selected.length}）
          </button>
        </div>
      )}
      {!visible.length && (
        <p>当前语言没有待核对内容。可在个人资料或申请答案中补充。</p>
      )}
      {visible.map((c) => {
        const { key, id, title, row, old, draft, verified, check, choices } = c;
        const value = row.value,
          valid = !!value.trim();
        return (
          <section key={id} className="personal-card">
            <div className="personal-actions">
              <strong>{title}</strong>
              <span>
                {check
                  ? old && !draft
                    ? "参考草稿 · 每次申请单独确认"
                    : "每次申请单独确认"
                  : verified
                    ? "已确认 · " + old.updated.slice(0, 10)
                    : draft
                      ? "未保存"
                      : old
                        ? "草稿"
                        : choices.length > 1
                          ? "多个候选，请选择"
                          : valid
                            ? "待确认"
                            : "未填写"}
              </span>
            </div>
            {!!choices.length && (
              <details open={!valid && choices.length > 1}>
                <summary>查看 {choices.length} 个候选来源</summary>
                {choices.map((x, i) => (
                  <div key={i}>
                    <button
                      disabled={busy}
                      onClick={() => edit(c, { ...x, selected: false })}
                    >
                      采用 · {x.source}
                    </button>
                    <pre>{x.value}</pre>
                  </div>
                ))}
              </details>
            )}
            <textarea
              aria-label={title}
              disabled={busy}
              value={value}
              rows={Math.min(9, Math.max(2, value.split("\n").length))}
              placeholder="可直接填写，或从现有内容选择"
              onChange={(e) =>
                edit(c, {
                  value: e.target.value,
                  selected: false,
                  source: scope ? (key.startsWith("gp:shared:") ? "国聘共用" : gpTracks[scope]) : "本人编辑",
                })
              }
            />
            <div className="personal-actions">
              <span>{row.source}</span>
              <select
                aria-label={title + " · 从原文选取"}
                value=""
                disabled={busy}
                onChange={(e) => {
                  const [type, n] = e.target.value.split(":");
                  const r = type === "m" ? items[n] : resumes[n];
                  if (r)
                    edit(c, {
                      source: r.title || r.name,
                      value: type === "m" ? r.body : r.resume_draft,
                      selected: false,
                    });
                }}
              >
                <option value="">选用其他素材或简历原文</option>
                {items.map((m, i) => (
                  <option key={m.id} value={"m:" + i}>
                    {m.title}
                  </option>
                ))}
                {resumes.map(
                  (r, i) =>
                    r.resume_draft && (
                      <option key={r.id} value={"r:" + i}>
                        {r.name}
                      </option>
                    ),
                )}
              </select>
              {old && (
                <button disabled={busy} onClick={() => save([c], false, true)}>
                  删除记录
                </button>
              )}
              {draft && (
                <button
                  disabled={busy}
                  onClick={() =>
                    set((d) => {
                      const next = { ...d };
                      delete next[id];
                      return next;
                    })
                  }
                >
                  撤销编辑
                </button>
              )}
              {!verified && (
                <button disabled={busy || !valid} onClick={() => save([c])}>
                  {check ? "保存参考" : "保存草稿"}
                </button>
              )}
              {review && !check && (
                <label>
                  <input
                    type="checkbox"
                    aria-label={"确认 " + title}
                    checked={!!draft?.selected}
                    disabled={busy || !valid}
                    onChange={(e) => edit(c, { selected: e.target.checked })}
                  />
                  已核对
                </label>
              )}
              {!review && !check && !verified && (
                <button
                  disabled={busy || !valid}
                  onClick={() => save([c], true)}
                >
                  确认保存
                </button>
              )}
              {!key.startsWith("private") &&
                (verified || (check && old && !draft)) && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      if (
                        check &&
                        !window.confirm(
                          "已核对本次岗位要求及答案有效性，确认复制？",
                        )
                      )
                        return;
                      try {
                        await navigator.clipboard.writeText(value);
                        notify("已复制到系统剪贴板");
                      } catch {
                        notify("请选中正文手动复制", true);
                      }
                    }}
                  >
                    复制{check ? "前确认" : ""}
                  </button>
                )}
            </div>
          </section>
        );
      })}
    </section>
    </>
  );
}
