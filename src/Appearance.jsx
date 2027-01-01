import { brandName, brandLocale, localName } from "./brand";
import avatar from "./avatar.svg";
import { useState, useLayoutEffect, useEffect } from "react";
import { Bell, Check, ChevronRight, Palette, Settings2 } from "lucide-react";
import { Modal, Button } from "./components";
import { ScheduleReview } from "./Reminders";
import { MailEditor } from "./Mailbox";

const palette = {
  pink: ["玫瑰奶霜", "#c7728c"],
  green: ["青梨抹茶", "#6a9984"],
  purple: ["雾紫藤花", "#a186bd"],
};
const key = "offerflow.appearance.v1";
function read() {
  try {
    const prefs = JSON.parse(localStorage.getItem(key));
    if (prefs && Object.hasOwn(palette, prefs.theme))
      return {
        theme: prefs.theme,
        nickname:
          typeof prefs.nickname === "string"
            ? prefs.nickname.slice(0, 4)
            : "KK",
        illustration: prefs.illustration !== false,
      };
  } catch {}
  return { theme: "pink", nickname: "KK", illustration: true };
}
export function useAppearance(notify) {
  const [prefs, set] = useState(read);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
  }, [prefs.theme]);
  useEffect(() => {
    const changed = (e) => {
      if (e.key === key || !e.key) set(read());
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  function change(patch) {
    const next = { ...prefs, ...patch };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      notify("外观已切换，浏览器未能保存偏好。", true);
    }
  }
  return { ...prefs, change };
}

export function Wordmark() {
  return (
    <span className="eBrand" title={brandName}>
      <svg viewBox="0 0 40 40" fill="var(--brand)" aria-hidden="true">
        {[0.84, 0.64, 0.98, 0.77, 0.58].map((opacity, i) => (
          <path
            key={i}
            transform={`rotate(${72 * i} 20 20)`}
            opacity={opacity}
            d="M20 20C14 17 8 6 16 2C25 -2 30 8 20 20Z"
          />
        ))}
        <circle fill="#f6bd6b" cx="20" cy="20" r="3.2" />
      </svg>
      <span>
        OfferBloom <em lang={brandLocale}>{localName}</em>
      </span>
    </span>
  );
}
export function Appearance({ view }) {
  return (
    <div className="eAppearance">
      <div role="group" aria-label="主题配色">
        {Object.entries(palette).map(([id, [name, color]]) => (
          <button
            key={id}
            aria-pressed={view.theme === id}
            onClick={() => view.change({ theme: id })}
          >
            <i style={{ background: color }}>
              {view.theme === id && <Check size={15} />}
            </i>
            {name}
          </button>
        ))}
      </div>
      <label>
        工作台称呼
        <input
          type="text"
          maxLength={4}
          value={view.nickname}
          placeholder="可留空"
          onChange={(e) => view.change({ nickname: e.target.value })}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={view.illustration}
          onChange={(e) => view.change({ illustration: e.target.checked })}
        />
        显示工作台插画
      </label>
      <small>外观偏好仅保存在当前浏览器，切换主题不影响简历文件。</small>
    </div>
  );
}

export function AppearanceSettings({ view }) {
  return (
    <section className="settings-section">
      <Palette size={23} />
      <div>
        <h2>外观与主题</h2>
        <Appearance view={view} />
      </div>
    </section>
  );
}

function AlertsPanel({
  reminders,
  mutate,
  notify,
  openJob,
  navigate,
  close,
  edit,
}) {
  const sections = Object.entries(reminders.sections).filter(
    ([, list]) => list.length,
  );
  return (
    <Modal title="近期提醒" onClose={close}>
      <div className="ePanel">
        <ScheduleReview
          {...{ reminders, mutate, notify }}
          edit={(mail) => {
            close();
            edit(mail);
          }}
        />
        {!sections.length && !reminders.review && (
          <p>暂无临近或待核对的安排。</p>
        )}
        {sections.map(([name, list]) => (
          <section key={name}>
            <strong>
              {name} · {list.length}
            </strong>
            {list.map((r) => (
              <button
                className="eAlert"
                key={r.id}
                onClick={() => {
                  close();
                  r.mail ? edit(r.mail) : openJob(r.job);
                }}
              >
                <span>
                  <b>{r.title}</b>
                  <small>
                    {r.at && r.at.replace("T", " ") + " · "}
                    {r.label}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </section>
        ))}
        <Button
          onClick={() => {
            close();
            navigate("plan");
          }}
        >
          返回求职工作台
        </Button>
      </div>
    </Modal>
  );
}
export function HeaderTools(props) {
  const {
    reminders: { pending },
    view,
    navigate,
  } = props;
  const [dialog, show] = useState(null);
  const [mail, edit] = useState(null);
  const close = () => show(null);
  return (
    <>
      <button
        onClick={() => show("alerts")}
        className={"eBell" + (pending ? " hasAlerts" : "")}
        aria-label="近期提醒"
        title="近期提醒"
      >
        <Bell size={20} strokeWidth={1.65} />
      </button>
      <button
        onClick={() => show("theme")}
        className="eProfile"
        aria-label="外观与设置"
        title="外观与设置"
      >
        <img alt="" src={avatar} />
      </button>
      {dialog === "theme" && (
        <Modal title="外观与设置" onClose={close}>
          <div className="ePanel">
            <Appearance view={view} />
            <Button
              icon={Settings2}
              onClick={() => {
                close();
                navigate("settings");
              }}
            >
              设置与数据
            </Button>
          </div>
        </Modal>
      )}
      {dialog === "alerts" && <AlertsPanel {...props} {...{ close, edit }} />}
      {mail && (
        <MailEditor {...props} initial={mail} onClose={() => edit(null)} />
      )}
    </>
  );
}
