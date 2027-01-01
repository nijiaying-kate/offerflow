import CareerProfile from "./CareerProfile";
import { learning, respondToSuggestion } from "./learning";
import { useMemo, useState } from "react";
import { BookOpenCheck, Search, SlidersHorizontal } from "lucide-react";
import { sameData, stateSchema } from "./model";
import { jobQuery, preferenceFields, records, retrieve } from "./knowledge";
import "./memory.css";

const empty = stateSchema.shape.memory.parse({});
const examples = {
  roles: "数据分析、Research Scientist",
  cities: "上海、東京",
  markets: "中国、日本",
  employers: "研究院、外企",
  style: "远程、混合办公",
  avoid: "外包、派遣",
  salary: "供自己核对，如年薪 600 万日元",
};
function Snippet({ item, remember }) {
  return (
    <details>
      <summary>
        <span>{item.kind}</span> {item.title}{" "}
        <small>{item.hits.join(" · ")}</small>
      </summary>
      <p>{item.text}</p>
      {["面试", "周报"].includes(item.kind) && (
        <button type="button" onClick={() => remember(item.text)}>
          摘录为经验草稿
        </button>
      )}
    </details>
  );
}

export function MemoryDesk({ state, mutate, notify }) {
  const { suggestions, groups } = useMemo(() => learning(state), [state]);
  const memory = state.memory || empty;
  const [edit, setEdit] = useState(null),
    [query, search] = useState(""),
    [jobId, choose] = useState("");
  const [entry, write] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const form = edit?.draft || memory;
  const change = (field, value) =>
    setEdit({ base: edit?.base || memory, draft: { ...form, [field]: value } });
  const docs = useMemo(
    () => records(state, { local: true }),
    [
      state.materials,
      state.library,
      state.resumes,
      state.jobs,
      state.interviewNotes,
      state.reviews,
      state.memory,
    ],
  );
  const job = state.jobs.find((j) => j.id === jobId);
  const matches = useMemo(
    () => retrieve(docs, job ? jobQuery(job) : query, 12),
    [docs, query, job],
  );
  const recent = useMemo(
    () =>
      docs
        .filter((d) => ["面试", "周报"].includes(d.kind))
        .reverse()
        .slice(0, 3),
    [docs],
  );
  async function save(fn, done) {
    wait(true);
    fail("");
    try {
      await mutate((s) => ({ ...s, memory: fn(s.memory || empty) }));
      done?.();
      notify("求职记忆已更新");
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function preferences() {
    save(
      (current) => {
        const next = { ...current };
        for (const k of [
          ...Object.keys(preferenceFields),
          "enabled",
          "includeFacts",
          "voice",
        ]) {
          if (form[k] === edit.base[k]) continue;
          if (current[k] !== edit.base[k] && current[k] !== form[k])
            throw Error("偏好已在别处修改。请复制草稿，取消后重新编辑。");
          next[k] = form[k];
        }
        return next;
      },
      () => setEdit(null),
    );
  }
  function remember(text = "", base = null) {
    if (entry && !window.confirm("放弃正在编辑的经验草稿？")) return;
    write({ text, base, share: base?.share || false });
  }
  function revise(base, fields) {
    save(
      (current) => {
        const lessons = current.lessons.slice();
        const i = base ? lessons.findIndex((x) => x.id === base.id) : -1;
        if (base && !sameData(lessons[i], base))
          throw Error("这条经验已变更，请重新核对。");
        if (!fields) lessons.splice(i, 1);
        else {
          const row = {
            id: crypto.randomUUID(),
            active: true,
            ...base,
            ...fields,
            updated: new Date().toISOString(),
          };
          if (base) lessons[i] = row;
          else lessons.unshift(row);
        }
        return { ...current, lessons };
      },
      () => write(null),
    );
  }
  return (
    <section className="ofMemory">
      <CareerProfile state={state}/>
      <div className="memoryPart">
        <h2>
          <Search size={18} /> 本地知识库
        </h2>
        <small>
          按岗位或关键词查找素材、已核实事实、简历、投递记录和复盘。仅在本机检索，检索结果不会自动发送。
        </small>
        <div className="memoryPair">
          <input
            type="search"
            aria-label="搜索本地知识库"
            placeholder="搜索经历、技能或面试问题"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              choose("");
            }}
          />
          <select
            aria-label="按岗位检索"
            value={jobId}
            onChange={(e) => {
              choose(e.target.value);
              search("");
            }}
          >
            <option value="">选择岗位，按岗位描述匹配</option>
            {state.jobs
              .filter((j) => !j.is_archived)
              .map((j) => (
                <option value={j.id} key={j.id}>
                  {j.company} · {j.role}
                </option>
              ))}
          </select>
        </div>
        {job || query.trim() ? (
          <>
            <small role="status">
              {matches.length
                ? "最相关的 " + matches.length + " 条资料"
                : "未命中，请换关键词或补充经历"}
            </small>
            {matches.map((item) => (
              <Snippet key={item.kind + item.id} {...{ item, remember }} />
            ))}
          </>
        ) : (
          <small>{docs.length} 条可检索资料 · 随原始记录更新</small>
        )}
      </div>
      <div className="memoryPart">
        <details className="ofLearn">
          <summary>待确认记忆 · {suggestions.length} 条</summary>
          <p>
            仅在本机汇总，同类行为至少 3
            次才建议。确认后才写入，面试经验默认仅本地使用。
          </p>
          {suggestions.map((s) => (
            <div key={s.key}>
              <b>
                {
                  {
                    roles: "优先方向",
                    avoid: "避开词",
                    lesson: "面试练习",
                    voice: "写作偏好",
                  }[s.field]
                }{" "}
                · {s.value}
              </b>
              <p>{s.reason}</p>
              <button
                disabled={busy || !!edit}
                onClick={() =>
                  save((current) => respondToSuggestion(current, s, true))
                }
              >
                确认记住
              </button>
              <button
                disabled={busy || !!edit}
                onClick={() =>
                  save((current) => respondToSuggestion(current, s, false))
                }
              >
                忽略建议
              </button>
            </div>
          ))}
          {edit && <small>请先保存或取消偏好修改。</small>}
          {!!memory.ignored?.length && (
            <button
              disabled={busy}
              onClick={() => save((current) => ({ ...current, ignored: [] }))}
            >
              恢复已忽略建议
            </button>
          )}
          <h3>投递反馈</h3>
          <p>
            仅统计投递已满 30 天、至少 5
            个独立岗位的方向、平台与简历版本，观察投递后前 30
            天的结果。少量样本不代表长期趋势。
          </p>
          {groups.map((g) => (
            <p key={g.field + g.key}>
              {g.title} · {g.total} 次投递 / {g.replies} 次回复 / {g.interviews}{" "}
              次面试 / {g.offers} 次 Offer
            </p>
          ))}
          {!groups.length && <small>目前样本不足，暂不归纳结果。</small>}
        </details>
        <h2>
          <SlidersHorizontal size={18} /> 求职偏好
        </h2>
        <small>
          多个关键词用顿号隔开。偏好只影响同阶段、同紧急程度的个性化排序，薪资仅作本地备忘。
        </small>
        <div className="memoryPair">
          {Object.entries(preferenceFields).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                disabled={busy}
                maxLength={300}
                placeholder={examples[key]}
                value={form[key]}
                onChange={(e) => change(key, e.target.value)}
              />
            </label>
          ))}
        </div>
        <label>
          已确认写作偏好
          <input
            disabled={busy}
            maxLength={300}
            value={form.voice || ""}
            onChange={(e) => change("voice", e.target.value)}
            placeholder="可选，将用于简历与申请文案生成"
          />
        </label>
        <label className="memoryCheck">
          <input
            disabled={busy}
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => change("enabled", e.target.checked)}
          />
          在今日求职中使用偏好
        </label>
        <label className="memoryCheck">
          <input
            disabled={busy}
            type="checkbox"
            checked={form.includeFacts}
            onChange={(e) => change("includeFacts", e.target.checked)}
          />
          允许 AI 在分析岗位时使用相关的已核实职业事实
        </label>
        <small>
          仅用于你启动的任务，排除私密字段和未确认的事实。偏好和经验随完整备份导出。
        </small>
        <div>
          <button
            className="memoryPrimary"
            disabled={!edit || busy}
            onClick={preferences}
          >
            保存偏好
          </button>
          {edit && (
            <button disabled={busy} onClick={() => setEdit(null)}>
              取消编辑
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => setEdit({ base: memory, draft: empty })}
          >
            重置偏好
          </button>
        </div>
      </div>
      <div className="memoryPart">
        <h2>
          <BookOpenCheck size={18} /> 长期经验
        </h2>
        <small>
          将面试反馈和周报中的经验整理成自己的提醒。原文留在本机，只有单独授权的经验会用于相关面试练习。
        </small>
        {!!recent.length && (
          <details>
            <summary>从面试与周报摘录</summary>
            {recent.map((item) => (
              <Snippet
                key={item.kind + item.id}
                item={{ ...item, text: item.body.slice(0, 1200), hits: [] }}
                remember={remember}
              />
            ))}
          </details>
        )}
        {!entry ? (
          <button
            className="memoryPrimary"
            onClick={() => remember()}
            disabled={busy}
          >
            新增经验
          </button>
        ) : (
          <div className="memoryEntry">
            <textarea
              aria-label="经验内容"
              value={entry.text}
              rows={4}
              maxLength={1200}
              disabled={busy}
              placeholder="例如，数据分析面试中先说明指标基线，再说明改进幅度。"
              onChange={(e) => write({ ...entry, text: e.target.value })}
            />
            <label className="memoryCheck">
              <input
                type="checkbox"
                disabled={busy}
                checked={entry.share}
                onChange={(e) => write({ ...entry, share: e.target.checked })}
              />
              允许相关面试 AI 使用这条经验
            </label>
            <button
              className="memoryPrimary"
              disabled={busy || !entry.text.trim()}
              onClick={() =>
                revise(entry.base, {
                  text: entry.text.trim(),
                  share: entry.share,
                })
              }
            >
              确认保存经验
            </button>
            <button disabled={busy} onClick={() => write(null)}>
              取消
            </button>
          </div>
        )}
        {memory.lessons.map((note) => (
          <article key={note.id}>
            <small>
              {note.active
                ? note.share
                  ? "可用于面试 AI"
                  : "仅本地"
                : "已停用"}{" "}
              · {note.updated.slice(0, 10)}
            </small>
            <p>{note.text}</p>
            <button
              disabled={busy || !!entry}
              onClick={() => remember(note.text, note)}
            >
              编辑经验
            </button>
            <button
              disabled={busy || !!entry}
              onClick={() => revise(note, { active: !note.active })}
            >
              {note.active ? "停用" : "启用"}
            </button>
            <button
              disabled={busy || !!entry}
              onClick={() => {
                if (
                  window.confirm(
                    "从当前工作区删除这条经验？历史备份和原始复盘不变。",
                  )
                )
                  revise(note, null);
              }}
            >
              删除经验
            </button>
          </article>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
