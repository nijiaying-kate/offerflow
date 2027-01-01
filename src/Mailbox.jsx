import Correspondence from "./Correspondence";
import {ScheduleReview} from "./Reminders";
import { useState, useSyncExternalStore } from "react";
import {
  Mail,
  Inbox,
  FileUp,
  CalendarPlus,
  Check,
  Plus,
  Trash2,
  RefreshCw,
  Bell,
  ArrowRight,
  X,
  Search,
} from "lucide-react";
import { Button, Modal, IconButton } from "./components";
import { download } from "./model";
import { parseEml } from "./eml";
import {
  mailboxOf,
  completionLimit,actionTitle,kinds,
  newAction,
  readMessage,
  reviseMail,
  saveMails,
  relatedJobs,
  localTime,
  calendarFile,
} from "./mail";
import "./workbench.css";
export { useOutlook } from "./useOutlook";

const providers = {
  outlook: "Mac 版 Outlook",
  gmail: "Gmail",
  paste: "粘贴",
  eml: "EML 文件",
  digest: "Outlook 摘要",
  guopin: "国聘 · 网易邮箱大师",
};
const format = (at) => (at ? at.replace("T", " ") : "时间待核对");
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const label = (j) => j.company + " · " + j.role;
const accountNames = {
  outlook: "Outlook · 日本及海外",
  guopin: "网易邮箱 · 国聘",
};
const accounts = Object.keys(accountNames);
const addressOf = (inbox, key) =>
  key === "guopin" ? inbox.guopin?.email : inbox.config.email;
const listen = (onChange) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
function ReminderButton({ inbox, account }) {
  const active = inbox.alerts[account];
  return (
    <Button
      icon={Bell}
      onClick={() => inbox.toggleAlerts(account)}
      aria-pressed={active}
    >
      {active ? "关闭邮件提醒" : "开启邮件提醒"}
    </Button>
  );
}
function OutlookSource({ inbox }) {
  const {
    config,
    busy,
    error,
    automatic,
    schedule,
    sync,
    last,
    connect,
    disconnect,
  } = inbox;
  return (
    <section className="wb-box wb-source">
      <div className="wb-line">
        <div>
          <strong>{config.email ? "Outlook 同步" : "本地导入"}</strong>
          <p>
            {last
              ? providers[last.source] +
                " · 上次同步 " +
                last.time +
                " · 新增 " +
                last.added +
                " 封"
              : inbox.receiving
                ? "已开启 Outlook 摘要接收"
                : "尚未同步"}
            {automatic ? " · 每 15 分钟检查一次" : ""}
          </p>
        </div>
        <div className="inline-actions">
          {config.email && (
            <Button
              icon={RefreshCw}
              disabled={busy}
              onClick={() => sync(config.connected ? "gmail" : "outlook")}
            >
              {busy
                ? "读取中…"
                : config.connected
                  ? "同步 Gmail"
                  : "读取 Outlook"}
            </Button>
          )}
          {config.email &&
            (automatic ||
              last?.source === (config.connected ? "gmail" : "outlook")) && (
              <Button
                disabled={busy}
                onClick={() =>
                  schedule(
                    automatic ? "" : config.connected ? "gmail" : "outlook",
                  )
                }
              >
                {automatic ? "暂停自动同步" : "开启自动同步"}
              </Button>
            )}
          <ReminderButton inbox={inbox} account="outlook" />
        </div>
      </div>
      {inbox.digest && (
        <div className="wb-line wb-digest">
          <p>
            Outlook 摘要 · {format(localTime(inbox.digest.updated))} 核对 ·{" "}
            {inbox.digest.count} 封<br />
            仅含 Codex 已核对的内容，未覆盖全部收件箱。
          </p>
          <div className="inline-actions">
            <Button disabled={busy} onClick={() => sync("digest")}>
              导入本地摘要
            </Button>
            <Button
              disabled={busy}
              aria-pressed={inbox.receiving}
              onClick={() => inbox.receiveDigest(!inbox.receiving)}
            >
              {inbox.receiving ? "暂停接收摘要" : "自动接收新摘要"}
            </Button>
          </div>
          {inbox.receiving && (
            <p>
              页面可见时自动导入更新的摘要。需要 Codex 另行核对 Outlook
              并更新本机文件。
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="wb-warn">
          {error}
        </p>
      )}
      {last?.source !== "digest" && last?.truncated && (
        <p className="wb-warn">
          本次仅读取部分邮件或正文，请在 Outlook 核对遗漏内容。
        </p>
      )}
      <details>
        <summary>连接方式与提醒范围</summary>
        <p>
          本机只读。Outlook 需保持打开并支持脚本，检查近 30 天收件箱最新 100
          封。同步保留识别到的求职邮件和纯文本，忽略附件。不会发送、标为已读或更改岗位状态。
        </p>
        <p>
          自动同步仅在 OfferBloom
          可见时运行。网页打开并允许通知后，确定时间的邮件事项会在临近 24
          小时、1 小时及到点时提醒。关闭网页后可用导出的日历文件。
        </p>
        {config.email?.endsWith("@gmail.com") && (
          <>
            <p>
              若 Mac 版 Outlook 不支持脚本，可直接授权同一 Gmail
              账号。只读权限覆盖整个邮箱，应用只检索最近 30
              天的招聘相关邮件，最多 60 封。重启服务后需重新连接。
            </p>
            {config.connected || config.pending ? (
              <Button disabled={busy} onClick={disconnect}>
                {config.pending ? "取消等待授权" : "断开 Gmail"}
              </Button>
            ) : config.configured ? (
              <Button disabled={busy} onClick={connect}>
                连接 Gmail 只读账号
              </Button>
            ) : (
              <p>
                需先配置 Google 桌面客户端。
                <a href="/docs/gmail.md" target="_blank" rel="noreferrer">
                  查看配置步骤 ↗
                </a>
              </p>
            )}
          </>
        )}
      </details>
    </section>
  );
}

function GuopinSource({ inbox }) {
  const { guopin, guopinBusy, guopinError, receivingGuopin } = inbox;
  return (
    <section className="wb-box wb-source">
      <div className="wb-line">
        <div>
          <strong>网易邮箱大师 · 国聘摘要</strong>
          <p>
            {guopin?.updated
              ? format(localTime(guopin.updated)) +
                " 核对 · 共 " +
                guopin.count +
                " 封国聘摘要"
              : "暂无可核实的摘要，可手动导入邮件。"}
            {guopin && (receivingGuopin ? " · 自动接收中" : " · 已暂停接收")}
          </p>
        </div>
        <div className="inline-actions">
          {guopin && (
            <>
              <Button
                disabled={guopinBusy || !guopin.count}
                onClick={() => inbox.sync("guopin")}
              >
                {guopinBusy ? "导入中…" : "导入国聘摘要"}
              </Button>
              <Button
                disabled={guopinBusy}
                aria-pressed={receivingGuopin}
                onClick={() => inbox.receiveGuopin(!receivingGuopin)}
              >
                {receivingGuopin ? "暂停接收国聘摘要" : "自动接收国聘摘要"}
              </Button>
            </>
          )}
          <ReminderButton inbox={inbox} account="guopin" />
        </div>
      </div>
      {guopinError && (
        <p role="alert" className="wb-warn">
          {guopinError}
        </p>
      )}
      <details>
        <summary>接收方式与提醒范围</summary>
        <p>
          Codex
          定时核对国聘和相关企业的招聘通知。页面可见时导入更新的本地摘要。暂停接收只影响此邮箱的导入，不会更改定时任务。
        </p>
        <p>
          明确的北京时间会换算为本机时间，时区不明的事项请核对原文。开启后，网页运行时会在临近
          24 小时、1 小时及到点时提醒。
        </p>
      </details>
    </section>
  );
}
export function MailEditor({
  inbox,
  account = "outlook",
  state,
  mutate,
  notify,
  navigate,
  openJob,
  initial,
  onClose,
}) {
  const [destination, setDestination] = useState(
    initial ? mailboxOf(initial) : account,
  );
  const [row, setRow] = useState(initial),
    [locked, lock] = useState(false),
    [error, fail] = useState("");
  const [q, query] = useState("");
  const [input, setInput] = useState({
    subject: "",
    from: "",
    receivedAt: localTime(Date.now()),
    body: "",
  });
  const job = state.jobs.find((j) => j.id === row?.jobId);
  const matches = row ? relatedJobs(state.jobs, row) : [];
  const change = (i, patch) =>
    setRow({
      ...row,
      actions: row.actions.map((a, n) => (i === n ? { ...a, ...patch } : a)),
    });
  async function save(remove = false) {
    if (locked) return;
    if (
      remove &&
      !confirm("仅删除本地邮件和安排？原邮箱不受影响，再次同步时可能重新导入。")
    )
      return;
    lock(true);
    try {
      await mutate((s) => {
        if (initial) return reviseMail(s, initial, remove ? null : row);
        if (row.jobId && !s.jobs.some((j) => j.id === row.jobId))
          throw Error("关联岗位已删除。");
        const next = saveMails(s, [row]);
        if (next.mail.length === (s.mail?.length || 0))
          throw Error("已保存过这封邮件，未重复添加。");
        return next;
      });
      notify(remove ? "已移除本地记录" : "邮件与安排已保存到本机");
      onClose();
      if (
        !initial &&
        destination !== account &&
        window.location.hash.startsWith("#mail")
      )
        navigate("mail/" + destination);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const close = () => {
    if (!locked) onClose();
  };
  const showError = (e) => fail(e.message);
  return (
    <Modal
      title={initial ? "邮件与安排" : row ? "核对识别结果" : "导入求职邮件"}
      onClose={close}
      wide
    >
      <div className="wb-edit">
        {!row ? (
          <label>
            保存到邮箱
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            >
              {accounts.map((key) => (
                <option key={key} value={key}>
                  {accountNames[key]} {addressOf(inbox, key)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            所属邮箱 · {accountNames[destination]}{" "}
            {addressOf(inbox, destination)}
          </p>
        )}
        {!row ? (
          <>
            <p>
              选择 .eml 文件，或粘贴一封邮件。附件和图片里的日期需手动补充。
            </p>
            <label className="button">
              <FileUp size={15} />
              选择 .eml 文件
              <input
                hidden
                type="file"
                accept=".eml,message/rfc822"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  e.target.value = "";
                  try {
                    fail("");
                    if (file.size > 15 * 1024 * 1024)
                      throw Error("单封邮件不能超过 15 MB。");
                    const mail = parseEml(
                      new Uint8Array(await file.arrayBuffer()),
                    );
                    if (mail.body.length > 30000)
                      fail("长邮件仅读取正文前 3 万字，请对照原文补充安排。");
                    setRow(readMessage(mail, "eml", destination));
                  } catch (err) {
                    showError(err);
                  }
                }}
              />
            </label>
            <label>
              主题
              <input
                placeholder="可选，默认使用正文首行"
                maxLength={500}
                value={input.subject}
                onChange={(e) =>
                  setInput({ ...input, subject: e.target.value })
                }
              />
            </label>
            <div className="wb-pair">
              <label>
                发件人
                <input
                  placeholder="公司或邮箱（可选）"
                  maxLength={500}
                  value={input.from}
                  onChange={(e) => setInput({ ...input, from: e.target.value })}
                />
              </label>
              <label>
                收件时间
                <input
                  type="datetime-local"
                  value={input.receivedAt}
                  onChange={(e) =>
                    setInput({ ...input, receivedAt: e.target.value })
                  }
                />
              </label>
            </div>
            <label>
              邮件正文
              <textarea
                placeholder="支持中文、日文和英文"
                rows={7}
                value={input.body}
                onChange={(e) => setInput({ ...input, body: e.target.value })}
              />
            </label>
            {input.body.length > 30000 && (
              <p className="wb-warn">仅保留前 3 万字，请精简后再识别。</p>
            )}
          </>
        ) : (
          <>
            <div>
              <h3>{row.subject}</h3>
              <p>
                {[
                  providers[row.source],
                  row.from,
                  row.receivedAt
                    ? format(localTime(row.receivedAt))
                    : "收件时间未知",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <details className="wb-original">
              <summary>
                {row.source === "guopin"
                  ? "查看国聘摘要"
                  : row.source === "digest"
                    ? "查看 Outlook 摘要"
                    : "查看邮件原文"}
              </summary>
              <pre>{row.body || "没有可读的正文"}</pre>
            </details>
            <Correspondence key={row.id} {...{row,state,setRow,job,notify}}/>
            <div className="wb-line">
              <b>安排 · {zone()}</b>
              <Button
                icon={Plus}
                disabled={row.actions.length >= 30}
                onClick={() =>
                  setRow({ ...row, actions: [...row.actions, newAction()] })
                }
              >
                添加事项
              </Button>
            </div>
            {row.actions.map((a, i) => (
              <div className="wb-action" key={i}>
                <div className="inline-actions">
                  <select
                    aria-label={"事项类型 " + (i + 1)}
                    value={a.kind}
                    onChange={(e) => change(i, { kind: e.target.value,timeType:undefined })}
                  >
                    {Object.entries(kinds).map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={"日期 " + (i + 1)}
                    type="date"
                    value={a.at.slice(0, 10)}
                    onChange={(e) =>
                      change(i, {
                        at: e.target.value
                          ? e.target.value + a.at.slice(10)
                          : "",
                        uncertain: !e.target.value,
                      })
                    }
                  />
                  <input
                    type="time"
                    aria-label={"时间 " + (i + 1)}
                    disabled={!a.at}
                    value={a.at.slice(11)}
                    onChange={(e) =>
                      change(i, {
                        at:
                          a.at.slice(0, 10) +
                          (e.target.value ? "T" + e.target.value : ""),
                        uncertain: false,
                      })
                    }
                  />
                  {["interview","assessment"].includes(a.kind)&&<select aria-label={"时间含义 "+(i+1)} value={a.timeType||""} onChange={e=>change(i,{timeType:e.target.value||undefined})}>
                    <option value="">自动 · {completionLimit({...a,timeType:undefined},row)?"完成期限":"预约开始"}</option>
                    <option value="meeting">预约开始</option><option value="deadline">完成期限</option>
                  </select>}
                  {completionLimit(a,row)&&<label>官方限时（分钟）
                    <input aria-label={"官方限时 "+(i+1)} type="number" min="1" max="1440" placeholder="待核实" value={a.duration??""} onChange={e=>change(i,{duration:e.target.value?Number(e.target.value):undefined})}/>
                  </label>}
                  {["interview","assessment"].includes(a.kind)&&!completionLimit(a,row)&&<label>时长（分钟）
                    <input aria-label={"时长（分钟） "+(i+1)} type="number" min="1" max="1440" placeholder="默认 60" value={a.minutes??""} onChange={e=>change(i,{minutes:e.target.value?Number(e.target.value):undefined})}/>
                  </label>}
                  <Button
                    onClick={() => change(i, { done: !a.done })}
                    icon={a.done ? Check : null}
                  >
                    {a.done ? "已完成 · 撤销" : "标为完成"}
                  </Button>
                  {row.actions.length > 1 && (
                    <IconButton
                      icon={X}
                      title="移除这一项"
                      onClick={() =>
                        setRow({
                          ...row,
                          actions: row.actions.filter((_, n) => i !== n),
                        })
                      }
                    />
                  )}
                </div>
                {a.evidence && <p>{a.evidence}</p>}
                {!a.done &&
                  (a.uncertain || !a.at ? (
                    <div className="inline-actions">
                      <span className="wb-warn">
                        待核对 · {a.at ? "以原文为准" : "未设日期"}
                      </span>
                      {a.at && (
                        <Button onClick={() => change(i, { uncertain: false })}>
                          确认时间
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Button
                      icon={CalendarPlus}
                      onClick={() =>
                        download(
                          calendarFile(row, i),
                          "offerflow-mail.ics",
                          "text/calendar;charset=utf-8",
                        )
                      }
                    >
                      导出日历
                    </Button>
                  ))}
              </div>
            ))}
            <div className="wb-pair">
              <label>
                查找岗位
                <input
                  value={q}
                  placeholder="筛选公司或岗位"
                  onChange={(e) => query(e.target.value)}
                />
              </label>
              <label>
                关联岗位
                <select
                  value={row.jobId}
                  onChange={(e) => setRow({ ...row, jobId: e.target.value })}
                >
                  <option value="">暂不关联</option>
                  {[
                    ...matches,
                    ...state.jobs.filter((j) => !matches.includes(j)),
                  ]
                    .filter(
                      (j) =>
                        j === job ||
                        (!j.is_archived &&
                          label(j).toLowerCase().includes(q.toLowerCase())),
                    )
                    .map((j) => (
                      <option key={j.id} value={j.id}>
                        {matches.includes(j) ? "推荐 · " : ""}
                        {label(j)}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            {initial && job && row.jobId === initial.jobId && (
              <div className="inline-actions">
                <Button
                  onClick={() => {
                    close();
                    openJob(job);
                  }}
                >
                  查看岗位
                </Button>
                <Button
                  onClick={() => {
                    close();
                    navigate("interview/" + encodeURIComponent(job.id));
                  }}
                >
                  准备这场面试
                </Button>
              </div>
            )}
            <p>
              未注明时区的时间按本机时区显示。保存不会改动岗位状态或原有截止日期。
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="wb-warn">
            {error}
          </p>
        )}
      </div>
      <div className="modal-actions">
        {initial && (
          <Button
            icon={Trash2}
            variant="danger-outline"
            disabled={locked}
            onClick={() => save(true)}
          >
            删除本地记录
          </Button>
        )}
        {!initial && row && (
          <Button
            onClick={() => {
              setRow(null);
              fail("");
            }}
          >
            返回编辑
          </Button>
        )}
        <Button disabled={locked} onClick={close}>
          取消
        </Button>
        {row ? (
          <Button variant="primary" disabled={locked} onClick={() => save()}>
            保存邮件与安排
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={!input.body.trim() || input.body.length > 30000}
            onClick={() => {
              try {
                fail("");
                setRow(
                  readMessage(
                    {
                      ...input,
                      receivedAt: input.receivedAt
                        ? new Date(input.receivedAt).toISOString()
                        : "",
                    },
                    "paste",
                    destination,
                  ),
                );
              } catch (e) {
                showError(e);
              }
            }}
          >
            识别安排
          </Button>
        )}
      </div>
    </Modal>
  );
}

export function Mailbox(props) {
  const { state, inbox, navigate } = props;
  const hash = useSyncExternalStore(listen, () => window.location.hash);
  const combined = hash.startsWith("#mail/all");
  const account = combined ? "all" : hash.split("/")[1] === "guopin" ? "guopin" : "outlook";
  const replies = hash.endsWith("/replies");
  const [editing, edit] = useState(false);
  const [views, setViews] = useState({});
  const view = views[account] || {};
  const filter = replies ? "待回复" : view.filter || "全部";
  const q = view.q || "";
  const update = (patch) =>
    setViews((prev) => ({
      ...prev,
      [account]: { ...prev[account], ...patch },
    }));
  function set(name) {
    update({ filter: name });
    if (replies && name !== "待回复") navigate("mail/" + account);
  }
  const jobs = new Map(state.jobs.map((j) => [j.id, label(j)]));
  const boxes = { outlook: [], guopin: [] };
  for (const m of state.mail || []) boxes[mailboxOf(m)].push(m);
  const all = (combined ? [...(state.mail || [])] : boxes[account]).sort((a, b) =>
    (b.receivedAt || b.updated).localeCompare(a.receivedAt || a.updated),
  );
  const open = (m) => m.actions.filter((a) => !a.done);
  const groups = {
    全部: all,
    待回复: all.filter((m) => open(m).some((a) => a.kind === "reply")),
    待核对: all.filter((m) => open(m).some((a) => a.uncertain || !a.at)),
    投递回执: all.filter((m) => m.actions.some((a) => a.kind === "receipt")),
    已完成: all.filter((m) => !open(m).length),
  };
  const rows = groups[filter].filter((m) =>
    [m.subject, m.from, m.body, jobs.get(m.jobId)]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <section className="workbench">
      <div className="wb-line wb-heading">
        <h1>求职邮箱</h1>
        <Button variant="primary" icon={Plus} onClick={() => edit(null)}>
          导入邮件
        </Button>
      </div>
      <ScheduleReview {...props} edit={edit} account={account}/>
      <div className="wb-accounts" role="group" aria-label="切换求职邮箱">
        {accounts.map((key) => {
          const items = boxes[key];
          const todo = items.filter((m) =>
            open(m).some((a) => a.kind === "reply"),
          ).length;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={key === account}
              onClick={() => {
                if (key !== account)
                  navigate("mail/" + key + (replies ? "/replies" : ""));
              }}
            >
              <span className={"wb-provider " + key}>
                <Mail size={19} />
              </span>
              <span>
                <strong>{accountNames[key]}</strong>
                <small>{addressOf(inbox, key) || "本地邮件"}</small>
              </span>
              <span className="wb-mail-total">
                {items.length} 封<small>{todo} 待回复</small>
              </span>
            </button>
          );
        })}
      </div>
      {combined ? <p>全部邮箱 · Outlook 与网易国聘</p> : account === "guopin" ? (
        <GuopinSource inbox={inbox} />
      ) : (
        <OutlookSource inbox={inbox} />
      )}
      <div className="wb-line">
        <div className="wb-tabs">
          {Object.entries(groups).map(([name, items]) => (
            <button
              key={name}
              aria-pressed={name === filter}
              onClick={() => set(name)}
            >
              {name} {items.length}
            </button>
          ))}
        </div>
        <div className="wb-search">
          <Search size={15} />
          <input
            type="search"
            value={q}
            aria-label="搜索邮件"
            placeholder="搜索邮件、公司或岗位"
            onChange={(e) => update({ q: e.target.value })}
          />
        </div>
      </div>
      <section className="wb-list" aria-label={combined ? "全部邮箱" : accountNames[account]}>
        {!rows.length && (
          <div className="wb-blank">
            <Inbox size={30} />
            <h3>
              {all.length
                ? "没有符合条件的邮件"
                : account === "guopin"
                  ? "暂无国聘邮件"
                  : "还没有保存的求职邮件"}
            </h3>
            <p>
              {all.length
                ? "换个关键词或筛选条件。"
                : account === "guopin" && inbox.receivingGuopin
                  ? "收到国聘相关通知后，核对过的摘要会出现在这里。"
                  : "导入一封邀请，回复期限和面试时间会分别显示在工作台。"}
            </p>
          </div>
        )}
        {rows.map((m) => (
          <button key={m.id} className="wb-message" onClick={() => edit(m)}>
            <Mail size={17} />
            <div>
              <strong>{m.subject}</strong>
              <p>
                {[combined && accountNames[mailboxOf(m)],m.from, jobs.get(m.jobId), providers[m.source]]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div>
              {!open(m).length
                ? m.actions.some((a) => a.kind === "receipt")
                  ? "投递回执 · 已归档"
                  : "已完成"
                : open(m).map((a, i) => (
                    <p key={i} className={a.uncertain ? "wb-warn" : ""}>
                      {actionTitle(a,m)} · {format(a.at)}
                      {a.at && a.uncertain ? " 待核对" : ""}
                    </p>
                  ))}
            </div>
            <ArrowRight size={15} />
          </button>
        ))}
      </section>
      <div className="wb-line">
        <p>邮件以纯文本保存在此浏览器，完整备份会包含这些记录。</p>
        <Button onClick={() => navigate("plan")}>查看近期安排</Button>
      </div>
      {editing !== false && (
        <MailEditor
          {...props}
          account={combined ? "outlook" : account}
          initial={editing}
          onClose={() => edit(false)}
        />
      )}
    </section>
  );
}
