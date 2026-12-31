import { awaitingReply } from "./lifecycle";
import ApplyDesk from "./ApplyDesk.jsx";
import { useMemo, useState } from "react";
import {
  ArrowDown,
  CalendarDays,
  ArrowUpRight,
  ChevronRight,
  Mail,
  Clock3,
  ListChecks,
  Send,
  Folders,
  FilePenLine,
  MessagesSquare,
  CalendarCheck,
} from "lucide-react";
import { applicationDays, offset } from "./daily";
import { monday, today } from "./model";
import CareerView from "./CareerView";
import { Button } from "./components";
import { mailboxOf, agenda, localTime, sortTime } from "./mail";
import { MailEditor } from "./Mailbox";
import "./sections.css";
import "./workbench.css";

export default function Today(props) {
  const {
    state,
    observed,
    mutate,
    notify,
    jobs,
    due,
    interviews,
    navigate,
    filterTracker,
    openJob,
    inbox,
  } = props;
  const [tab, choose] = useState("优先处理"),
    [edit, show] = useState(false);
  const day = today(),
    clock = localTime(inbox.now);
  const week = monday(new Date(day + "T12:00:00"));
  const days = useMemo(() => applicationDays(jobs, observed), [jobs, observed]);
  const total = Array.from(
    { length: 7 },
    (_, i) => days.get(offset(week, i))?.length || 0,
  ).reduce((a, b) => a + b, 0);
  const waiting = jobs.filter((j) =>
    awaitingReply(j, observed.get(j.r_agent?.platform_id)),
  );
  const rows = useMemo(
    () => agenda(state, observed),
    [state.jobs, state.mail, observed],
  );
  const uncertain = rows.filter((r) => r.uncertain);
  const scheduled = rows.filter((r) => !r.uncertain);
  const late = scheduled.filter((r) => sortTime(r.at) < clock);
  const horizon = offset(day, 7);
  const soon = scheduled.filter(
    (r) => sortTime(r.at) >= clock && r.at.slice(0, 10) <= horizon,
  );
  const replies = rows.filter((r) => r.kind === "reply");
  const pendingFacts = state.library?.filter((r) => !r.verified).length || 0;
  const priority = [
    ...soon.filter((r) => r.at.startsWith(day)),
    ...late.slice(-2).reverse(),
    ...uncertain.slice(0, 2),
    ...soon.filter((r) => !r.at.startsWith(day)),
  ].slice(0, 5);
  const groups = {
    优先处理: priority,
    "近 7 天": soon,
    已逾期: [...late].reverse(),
    待核对: uncertain,
    全部: rows,
  };
  const next = soon.filter((r) => r.at.startsWith(day)).length;
  const open = (r) => (r.mail ? show(r.mail) : openJob(r.job));
  return (
    <section className="todayDesk workbench">
      <div className="wb-line wb-heading">
        <div>
          <h1>求职工作台</h1>
          <p>
            {new Date(inbox.now).toLocaleDateString("zh-CN", {
              month: "long",
              day: "numeric",
              weekday: "long",
            })}{" "}
            · {next ? "今天还有 " + next + " 项安排" : "今天暂无定时安排"}
            {late.length ? " · " + late.length + " 项逾期" : ""}
          </p>
        </div>
        <div className="inline-actions">
          <Button
            icon={ArrowDown}
            onClick={() =>
              document
                .getElementById("work-queue")
                ?.scrollIntoView({ block: "start" })
            }
          >
            查看投递队列
          </Button>
          <Button icon={Mail} onClick={() => show(null)}>
            导入邮件
          </Button>
        </div>
      </div>
      <div className="deskMetrics">
        {[
          ["本周投递", total, () => navigate("daily"), Send],
          ["7 天内申请截止", due.length, () => filterTracker("", true), Clock3],
          [
            "等待企业回复",
            waiting.length,
            () => filterTracker("awaiting"),
            MessagesSquare,
          ],
          [
            "面试中",
            interviews.length,
            () => filterTracker("interviewing"),
            CalendarCheck,
          ],
        ].map(([name, value, click, Icon]) => (
          <button key={name} onClick={click}>
            <Icon size={18} />
            {name}
            <strong>{value}</strong>
          </button>
        ))}
      </div>
      <div className="wb-columns">
        <section className="wb-box wb-agenda">
          <div className="wb-line">
            <h2>
              <CalendarDays size={18} />
              近期安排
            </h2>
            <small>{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
          </div>
          <div className="wb-tabs">
            {Object.entries(groups).map(([name, list]) => (
              <button
                key={name}
                aria-pressed={tab === name}
                onClick={() => choose(name)}
                className={name === "已逾期" && list.length ? "wb-warn" : ""}
              >
                {name} {list.length}
              </button>
            ))}
          </div>
          <div className="wb-scroll">
            {!groups[tab].length && (
              <div className="wb-blank">
                <ListChecks size={28} />
                <h3>
                  {tab === "近 7 天" ? "未来 7 天暂无定时安排" : "这里暂无事项"}
                </h3>
                {uncertain.length > 0 ? (
                  <Button onClick={() => choose("待核对")}>
                    核对 {uncertain.length} 项邮件安排
                  </Button>
                ) : (
                  <p>邮件里的面试、回复期限和岗位截止日会显示在这里。</p>
                )}
              </div>
            )}
            {groups[tab].map((r) => {
              const d = r.at.slice(0, 10);
              return (
                <button key={r.id} className="wb-event" onClick={() => open(r)}>
                  <time
                    className={
                      !r.uncertain && sortTime(r.at) < clock ? "wb-warn" : ""
                    }
                  >
                    {d === day
                      ? "今天"
                      : d === offset(day, 1)
                        ? "明天"
                        : d
                          ? d.slice(0, 4) === day.slice(0, 4)
                            ? d.slice(5).replace("-", "/")
                            : d
                          : "待核对"}
                    <small>{r.at.slice(11) || (d ? "未注明时刻" : "")}</small>
                  </time>
                  <span>
                    <strong>{r.title}</strong>
                    <small>
                      {r.mail
                        ? mailboxOf(r.mail) === "guopin"
                          ? "国聘"
                          : "Outlook"
                        : "岗位"}{" "}
                      · {r.label}
                      {!r.uncertain && sortTime(r.at) < clock
                        ? " · 已逾期"
                        : ""}
                      {r.uncertain ? " · 待核对" : ""}
                    </small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              );
            })}
          </div>
        </section>
        <div className="wb-stack">
          <section className="wb-box wb-inbox">
            <div className="wb-line">
              <h2>
                <Mail size={18} />
                求职邮箱
              </h2>
              <button className="wb-link" onClick={() => navigate("mail")}>
                管理邮箱 <ArrowUpRight size={14} />
              </button>
            </div>
            {["outlook", "guopin"].map((key) => {
              const domestic = key === "guopin";
              const address = domestic
                ? inbox.guopin?.email
                : inbox.config.email;
              const digest = domestic ? inbox.guopin : inbox.digest;
              const error = domestic ? inbox.guopinError : inbox.error;
              const receiving = domestic
                ? inbox.receivingGuopin
                : inbox.receiving;
              return (
                <button
                  className="wb-account-link"
                  key={key}
                  onClick={() => navigate("mail/" + key)}
                >
                  <span>
                    {domestic ? "网易 · 国聘" : "Outlook"}{" "}
                    <ChevronRight size={14} />
                  </span>
                  <small>{address || "本地邮件"}</small>
                  <small>
                    {error
                      ? "同步异常，请检查"
                      : digest?.updated
                        ? localTime(digest.updated).replace("T", " ") +
                          " 核对 · " +
                          digest.count +
                          " 封摘要" +
                          (receiving ? "" : " · 暂停接收")
                        : !domestic && inbox.last
                          ? "上次同步 " + inbox.last.time
                          : "可手动导入邮件"}
                  </small>
                </button>
              );
            })}
            <div className="wb-counts">
              <button onClick={() => navigate("mail/all/replies")}>
                <b>{new Set(replies.map((r) => r.mail.id)).size}</b>待我回复
              </button>
              <button onClick={() => choose("待核对")}>
                <b>{uncertain.length}</b>待核对事项
              </button>
            </div>
          </section>
          <section className="wb-box wb-tools">
            {[
              ...(pendingFacts
                ? [
                    [
                      FilePenLine,
                      "核对预填资料 · " + pendingFacts,
                      "materials/verify",
                    ],
                  ]
                : []),
              [Folders, "准备面试与记录反馈", "interview"],
              [ListChecks, "分析新岗位", "journey"],
            ].map(([Icon, t, key]) => (
              <button key={t} onClick={() => navigate(key)}>
                <Icon size={16} />
                {t}
                <ChevronRight size={14} />
              </button>
            ))}
          </section>
        </div>
      </div>
      <ApplyDesk
        {...{ state, mutate, notify, navigate, openJob, observed, clock }}
      />
      <CareerView />
      {edit !== false && (
        <MailEditor {...props} initial={edit} onClose={() => show(false)} />
      )}
    </section>
  );
}
