import { useState } from "react";
import { offerBudget } from "./preparation";
import { isMynavi } from "./mynavi";
import { Modal } from "./components";
const fields = {
  salary: "每月基本工资",
  bonus: "全年奖金",
  deductions: "平均每月税费与社保",
  rent: "每月住房支出",
  expenses: "每月其他生活费",
  overtime: "月均加班小时",
};
const empty = {
  currency: "CNY",
  salary: "",
  bonus: 0,
  deductions: 0,
  rent: 0,
  expenses: 0,
  overtime: 0,
  location: "",
  growth: "",
};
const money = (value, unit) =>
  value === null
    ? "汇率待填"
    : value.toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + " " + unit;
function EditOffer({ job, close, mutate, notify }) {
  const [data, set] = useState(
    () =>
      job.offerTerms || {
        ...empty,
        location: job.location,
        currency:
          isMynavi(job) ||
          job.direct_country === "JP" ||
          job.linkedin_country === "JP" ||
          job.r_agent
            ? "JPY"
            : "CNY",
      },
  );
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  function field(key) {
    return {
      value: data[key],
      onChange: (e) => set({ ...data, [key]: e.target.value }),
    };
  }
  async function submit(e) {
    e.preventDefault();
    lock(true);
    try {
      const terms = { ...data };
      for (const k of Object.keys(fields)) terms[k] = Number(terms[k]);
      await mutate((s) => {
        const current = s.jobs.find((j) => j.id === job.id);
        if (!current || current.updated_at !== job.updated_at)
          throw Error("岗位已更新，请重新打开比较。");
        return {
          ...s,
          jobs: s.jobs.map((j) =>
            j === current
              ? {
                  ...j,
                  offerTerms: terms,
                  updated_at: new Date().toISOString(),
                }
              : j,
          ),
        };
      });
      notify("已保存 Offer 条件");
      close();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <Modal title={"Offer 条件 · " + job.company} onClose={close} wide>
      <form className="p3 panelBody" onSubmit={submit}>
        <p>
          {job.role} ·
          全部金额均用所选币种填写，税费请自行估算并包含奖金对应的扣款。
        </p>
        <div className="p3grid">
          <label>
            币种
            <select {...field("currency")}>
              <option value="CNY">人民币 CNY</option>
              <option value="JPY">日元 JPY</option>
            </select>
          </label>
          <label>
            工作地点
            <input {...field("location")} maxLength={500} />
          </label>
          {Object.entries(fields).map(([k, t]) => (
            <label key={k}>
              {t}
              <input
                required
                type="number"
                min="0"
                max={k === "overtime" ? 744 : 1e12}
                step="0.01"
                {...field(k)}
              />
            </label>
          ))}
        </div>
        <label>
          发展空间与其他条件
          <textarea rows={3} maxLength={5000} {...field("growth")} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="p3primary">
          保存 Offer 条件
        </button>
      </form>
    </Modal>
  );
}
export default function OfferCompare({ state, mutate, notify, openJob }) {
  const [editing, edit] = useState(null),
    [rate, change] = useState(null);
  const offers = state.jobs.filter(
    (j) =>
      j.status === "offer" ||
      j.offerTerms ||
      j.events.some((e) => e.status === "offer"),
  );
  const fx = rate ?? state.cnyPer100Jpy ?? "";
  async function save(e) {
    e.preventDefault();
    try {
      await mutate((s) => ({
        ...s,
        cnyPer100Jpy: fx ? Number(fx) : undefined,
      }));
      change(null);
      notify("汇率情景已保存");
    } catch (e) {
      notify(e.message, true);
    }
  }
  return (
    <details className="p3 offerCompare">
      <summary>Offer 对比与中日生活预算 · {offers.length}</summary>
      {!offers.length ? (
        <p>将岗位状态设为 Offer 后，可在这里填写待遇并比较。</p>
      ) : (
        <>
          <form className="p2row" onSubmit={save}>
            <label>
              100 日元折合人民币
              <input
                type="number"
                step="any"
                min="0.000001"
                value={fx}
                onChange={(e) => change(e.target.value)}
                placeholder="手动输入情景汇率"
              />
            </label>
            <button>保存情景汇率</button>
          </form>
          <small>
            月结余 = 基本月薪 + 全年奖金 ÷ 12 − 月均税费社保 − 住房 −
            其他生活费。按输入值估算，未填汇率时仅展示原币。零值按零计算。
          </small>
          <div className="offerGrid">
            {offers.map((j) => {
              const t = j.offerTerms;
              const b = t && offerBudget(t, Number(fx));
              return (
                <article key={j.id}>
                  <button onClick={() => openJob(j)}>
                    {j.company} · {j.role}
                  </button>
                  {j.status !== "offer" && <small>历史 Offer</small>}
                  {t ? (
                    <>
                      <p>
                        {t.location || "地点待补"} · 每月加班 {t.overtime} 小时
                      </p>
                      <small>预计每月结余</small>
                      <strong>{money(b.monthly, t.currency)}</strong>
                      {t.currency === "JPY" && <b>{money(b.cny, "CNY")}</b>}
                      <dl>
                        {[
                          ["税前年收入", b.annual],
                          ["月薪", t.salary],
                          ["年奖", t.bonus],
                          ["月均税费社保", t.deductions],
                          ["月生活支出", t.rent + t.expenses],
                        ].map(([label, v]) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd>{money(v, t.currency)}</dd>
                          </div>
                        ))}
                      </dl>
                      <p>{t.growth || "发展空间待补充"}</p>
                    </>
                  ) : (
                    <p>尚未填写待遇</p>
                  )}
                  <button onClick={() => edit(j)}>
                    {t ? "编辑待遇" : "填写待遇"}
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}
      {editing && (
        <EditOffer
          job={editing}
          mutate={mutate}
          notify={notify}
          close={() => edit(null)}
        />
      )}
    </details>
  );
}
