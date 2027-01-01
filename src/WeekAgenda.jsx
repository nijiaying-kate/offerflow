import { useState } from "react";
import { ChevronLeft, ChevronRight, ListFilter } from "lucide-react";
import { offset } from "./daily";
import { monday } from "./model";
import { timing } from "./schedule";
import { mailboxOf } from "./mail";

const date = (d) => new Date(d + "T12:00:00");
const weekday = (d) => "日一二三四五六"[date(d).getDay()];
const short = (d) =>
  date(d).getMonth() + 1 + " 月 " + date(d).getDate() + " 日";
const addDays = (d, n) => offset(d, n);

function Entry({ row: r, clock, open }) {
  const state = timing(r, clock);
  const type = !r.limit && ["interview", "assessment"].includes(r.kind) ? "meeting" : "due";
  const time = r.at.slice(11, 16);
  const source = r.mail
    ? mailboxOf(r.mail) === "guopin"
      ? "国聘"
      : "Outlook"
    : r.job?.source || "岗位";
  const label = r.kind === "apply" ? "申请截止" : r.label;
  return (
    <button
      type="button"
      className={"wb-event eEvent " + type + " " + state}
      onClick={() => open(r)}
    >
      <time>{time || (r.at ? "当天" : "待定")}</time>
      <span>
        <strong>
          {r.job?.company || r.title} · {label}
        </strong>
        <small>
          {[
            state === "late"
              ? "已逾期"
              : state === "ongoing"
                ? "进行中"
                : r.uncertain
                  ? "待核对"
                  : "",
            r.job?.role,
            source,
            r.limit ? (r.duration ? "限时 "+r.duration+" 分钟" : "时长待核实") : r.minutes && time ? r.minutes + " 分钟" : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
    </button>
  );
}
export default function WeekAgenda({
  rows,
  groups,
  day,
  clock,
  open,
  tab,
  choose,
}) {
  const [selection, select] = useState("");
  const [filters, show] = useState(false);
  const chosen = selection || day;
  const mondayOf = monday(date(chosen));
  const dates = Array.from({ length: 7 }, (_, i) => addDays(mondayOf, i));
  function pick(d) {
    select(d);
    choose("");
  }
  // Start with the existing rolling priority list so a Sunday still shows Monday's appointments.
  const recent = groups["近 7 天"];
  const weekly = selection
    ? rows.filter(
        (r) =>
          !r.uncertain &&
          r.at.slice(0, 10) >= chosen &&
          r.at.slice(0, 10) <= dates[6],
      )
    : recent;
  const list = tab ? groups[tab] : weekly;
  const byDate = new Map();
  if (!tab && selection) byDate.set(chosen, []);
  for (const r of list) {
    const key = r.uncertain ? "" : r.at.slice(0, 10);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(r);
  }
  const urgent = groups["已逾期"].length + groups["待核对"].length;
  return (
    <section className="eCard weekAgenda" aria-label="近期安排">
      <div className="eBetween">
        <h2>{tab || (!selection ? "近期安排" : "本周安排")}</h2>
        <div className="weekSwitch">
          <button
            aria-label="上一周"
            onClick={() => pick(addDays(mondayOf, -7))}
          >
            <ChevronLeft size={16} />
          </button>
          <button title="回到今天" onClick={() => pick("")}>
            {date(chosen).getMonth() + 1} 月
          </button>
          <button
            aria-label="下一周"
            onClick={() => pick(addDays(mondayOf, 7))}
          >
            <ChevronRight size={16} />
          </button>
          <button
            aria-label="筛选日程"
            aria-expanded={filters}
            onClick={() => show(!filters)}
          >
            <ListFilter size={16} />
          </button>
        </div>
      </div>
      <div className="eWeek">
        {dates.map((d) => (
          <button
            key={d}
            aria-label={short(d)}
            aria-pressed={!tab && d === chosen}
            onClick={() => pick(d)}
          >
            <span>{weekday(d)}</span>
            <b>{date(d).getDate()}</b>
            <i
              className={
                rows.some((r) => !r.uncertain && r.at.startsWith(d))
                  ? "marked"
                  : ""
              }
            />
          </button>
        ))}
      </div>
      {(tab || selection) && (
        <button className="eReturn" onClick={() => pick("")}>
          回到今天
        </button>
      )}
      {(filters || urgent > 0 || tab) && (
        <div className="wb-tabs">
          {Object.entries(groups).map(
            ([name, items]) =>
              (filters ||
                tab === name ||
                (["已逾期", "待核对"].includes(name) && items.length > 0)) && (
                <button
                  key={name}
                  aria-pressed={tab === name}
                  onClick={() => choose(tab === name ? "" : name)}
                >
                  {name} {items.length}
                </button>
              ),
          )}
        </div>
      )}
      <div className="eDays" key={chosen + tab}>
        {byDate.size === 0 && (
          <p className="eEmpty">
            {tab ? "这里暂无事项" : "未来 7 天暂无定时安排"}
          </p>
        )}
        {Array.from(byDate, ([d, entries]) => (
          <section className="dayGroup" key={d}>
            <h3 className={d === day ? "today" : ""}>
              {d === day ? "今天" : d ? short(d) : "待核对"}
              <small>{d && "周" + weekday(d)}</small>
            </h3>
            {!entries.length && <p className="eEmpty">这天没有安排</p>}
            {entries.map((r) => (
              <Entry key={r.id} row={r} clock={clock} open={open} />
            ))}
          </section>
        ))}
      </div>
      <small className="eZone">
        {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </small>
    </section>
  );
}
