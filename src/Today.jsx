import { deadlines } from "./planRules";
import { DeadlineList } from "./PlanPanels";
import WeeklyStrategy from "./WeeklyStrategy";
import WeekAgenda from "./WeekAgenda";
import { scenes } from "./deskScene";
import { Followups, ScheduleReview } from "./Reminders";
import { needsReview } from "./facts";
import ApplyDesk from "./ApplyDesk.jsx";
import { useMemo, useRef, useState } from "react";
import {
  Sun,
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
import { groupApplications, applicationTotals } from "./daily";
import { monday } from "./model";
import CareerView from "./CareerView";
import { Button } from "./components";
import { MailEditor } from "./Mailbox";
import "./sections.css";
import "./workbench.css";

export default function Today(props) {
  const {
    reminders,
    view,
    state,
    observed,
    mutate,
    notify,
    interviews,
    navigate,
    filterTracker,
    openJob,
    inbox,
  } = props;
  const [slot, setSlot] = useState(null),
    [assistant, setAssistant] = useState(null);
  const [tab, choose] = useState(""),
    [edit, show] = useState(false);
  const { clock, day, rows, groups, overdue, history, facts } = reminders;
  const queue = useRef(null),
    limits = useRef(null);
  const upcoming = useMemo(() => deadlines(rows, clock), [rows, clock]);
  const openLimits = () => {
    limits.current.open = true;
    limits.current.scrollIntoView({ block: "nearest" });
  };
  const week = monday(new Date(day + "T12:00:00"));
  const days = useMemo(() => groupApplications(history), [history]);
  const { total, unique } = useMemo(
    () => applicationTotals(days, week, state.sameJobPairs),
    [days, week, state.sameJobPairs],
  );
  const waiting = useMemo(
    () => history.filter((r) => r.waiting).length,
    [history],
  );
  const replies = useMemo(
    () =>
      new Set(rows.filter((r) => r.kind === "reply").map((r) => r.mail.id))
        .size,
    [rows],
  );
  const { pendingFacts, unverified, affected } = useMemo(() => {
    let pendingFacts = 0,
      unverified = 0;
    for (const row of state.library || []) {
      if (row.verified) continue;
      if (row.key.startsWith("fact:")) unverified++;
      else pendingFacts++;
    }
    const affected = state.resumes.filter((r) =>
      needsReview(r, state.library),
    ).length;
    return { pendingFacts, unverified, affected };
  }, [state.library, state.resumes]);
  const hour = new Date(inbox.now).getHours();
  const greeting =
    hour < 5
      ? "夜深了"
      : hour < 12
        ? "早上好"
        : hour < 18
          ? "下午好"
          : "晚上好";
  const viewQueue = () => {
    queue.current.open = true;
    queue.current.scrollIntoView({ block: "start" });
  };
  const open = (r) => (r.mail ? show(r.mail) : openJob(r.job));
  return (
    <section className="todayDesk workbench">
      <section className={"eHero" + (view.illustration ? "" : " noScene")}>
        <div className="eDate">
          <Sun size={17} />
          {new Date(inbox.now).toLocaleDateString("zh-CN", {
            month: "long",
            day: "numeric",
          })}{" "}
          · 星期{"日一二三四五六"[new Date(inbox.now).getDay()]}
        </div>
        <h1>
          {greeting}
          {view.nickname.trim() && (
            <>
              ，
              <em className={view.nickname.length > 2 ? "longName" : ""}>
                {view.nickname.trim()}
              </em>
            </>
          )}
          <svg aria-hidden="true" viewBox="0 0 34 32" width="27" height="26">
            <path
              fill="#d69848"
              d="M13 3Q15 15 24 16Q15 17 13 30Q11 17 2 16Q11 15 13 3M26 0Q27 6 32 7Q27 8 26 14Q25 8 20 7Q25 6 26 0"
            />
          </svg>
        </h1>
        {view.illustration && (
          <img className="still" alt="" src={scenes[view.theme]} />
        )}
        <div className="deskMetrics">
          {[
            ["本周投递", total, () => navigate("daily"), Send],
            [
              "7 天内截止",
              upcoming.filter((g) => g.band < 2).length,
              openLimits,
              Clock3,
            ],
            [
              "等待回复",
              waiting,
              () => filterTracker("awaiting"),
              MessagesSquare,
            ],
            [
              "面试中",
              interviews,
              () => filterTracker("interviewing"),
              CalendarCheck,
            ],
          ].map(([name, value, click, Icon]) => (
            <button key={name} onClick={click}>
              <Icon size={18} />
              {name === "本周投递" ? (
                <span>
                  本周投递<small>{unique} 个独立岗位</small>
                </span>
              ) : (
                name
              )}
              <strong>
                {value}
                {name === "本周投递" && " 次"}
              </strong>
            </button>
          ))}
        </div>
      </section>
      <div ref={setAssistant} />
      <div className="eDashboard">
        <div className="eHighlights" ref={setSlot} />
        <div className="p6Dates">
          <details className="ofAssist" ref={limits}>
            <summary>未来 14 天截止 · {upcoming.length} 组</summary>
            <DeadlineList groups={upcoming} open={open} />
          </details>
          <WeekAgenda
            key={day}
            {...{ rows, groups, day, clock, open, tab, choose }}
          />
        </div>
      </div>
      <WeeklyStrategy
        {...{ state, history, day, week, mutate, notify, navigate }}
      />
      <ScheduleReview {...{ reminders, mutate, notify }} edit={show} />
      <Followups {...{ day, due: overdue, mutate, notify, openJob }} />
      <details
        ref={queue}
        className="deskDrawer"
        open={location.hash.startsWith("#plan/queue/") || undefined}
      >
        <summary>完整投递队列 · 筛选与连续投递</summary>
        <ApplyDesk
          focus={{
            upcoming,
            slot,
            assistant,
            rows,
            overdue,
            history,
            facts,
            show,
            navigate,
            viewQueue,
          }}
          {...{ state, mutate, notify, navigate, openJob, observed, clock }}
        />
      </details>
      <div className="inline-actions eShortcuts">
        <Button icon={Mail} onClick={() => navigate("mail")}>
          管理邮箱
        </Button>
        {(inbox.config.email || inbox.error) && (
          <button onClick={() => navigate("mail/outlook")}>
            Outlook{inbox.error && " · 同步异常"}
            {inbox.config.email && <small>{inbox.config.email}</small>}
          </button>
        )}
        {(inbox.guopin?.email || inbox.guopinError) && (
          <button onClick={() => navigate("mail/guopin")}>
            网易 · 国聘{inbox.guopinError && " · 同步异常"}
            {inbox.guopin?.email && <small>{inbox.guopin.email}</small>}
          </button>
        )}
        <button onClick={() => navigate("mail/all/replies")}>
          待我回复 · {replies}
        </button>
        <Button onClick={() => show(null)}>导入邮件</Button>
      </div>
      <details className="deskDrawer">
        <summary>
          资料核对与求职工具
          {pendingFacts + unverified + affected > 0 &&
            " · " + (pendingFacts + unverified + affected) + " 项待核对"}
        </summary>
        <section className="wb-tools">
          {[
            ...(unverified
              ? [
                  [
                    FilePenLine,
                    "核对个人事实 · " + unverified,
                    "materials/facts",
                  ],
                ]
              : []),
            ...(affected
              ? [[FilePenLine, "复核简历引用 · " + affected, "resumes"]]
              : []),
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
        <CareerView />
      </details>
      {edit !== false && (
        <MailEditor {...props} initial={edit} onClose={() => show(false)} />
      )}
    </section>
  );
}
