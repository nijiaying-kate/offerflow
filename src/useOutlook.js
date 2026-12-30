import { useEffect, useRef, useState } from "react";
import {
  mailboxOf,
  agenda,
  localTime,
  readMessage,
  saveMails,
  sortTime,
} from "./mail";

const autoKey = "offerflow:auto-mail";
const guopinKey = "offerflow:guopin-summary";
const digestKey = "offerflow:summary";
const alertKey = "offerflow:mail-alerts";
const lastKey = "offerflow:last-mail";
const interval = 15 * 60 * 1000;
const unsupported =
  "自动读取需要在本机 127.0.0.1 的 5174 或 5173 端口运行开发服务。";

async function call(source, action) {
  if (source === "digest" || source === "guopin") {
    action = source;
    source = "outlook";
  }
  const response = await fetch("/__" + source, {
    method: "POST",
    cache: "no-store",
    headers: { "X-OfferFlow": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error(unsupported);
  const data = await response.json();
  if (!response.ok || data.error) throw Error(data.error || unsupported);
  return data;
}
function saved(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

export function useOutlook(state, mutate, notify) {
  const [digest, setDigest] = useState(null);
  const [guopin, setGuopin] = useState(null);
  const [domestic, setDomestic] = useState(() => saved(guopinKey));
  // Configuring the dedicated local file opts this account into summary import.
  const sameAccount = !!guopin && guopin.email === domestic.email;
  const receivingGuopin = !!guopin && !(sameAccount && domestic.paused);
  function receiveGuopin(on, updated = sameAccount ? domestic.updated : "") {
    const setting = { email: guopin.email, paused: !on, updated };
    localStorage.setItem(guopinKey, JSON.stringify(setting));
    setDomestic(setting);
  }
  const [summary, setSummary] = useState(() => saved(digestKey));
  function receiveDigest(on, updated = "") {
    const setting = on ? { email: config.email, updated } : {};
    localStorage.setItem(digestKey, JSON.stringify(setting));
    setSummary(setting);
  }
  const [config, setConfig] = useState({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const receiving = !!config.email && config.email === summary.email;
  const [last, setLast] = useState(() => saved(lastKey)),
    [auto, setAuto] = useState(() => saved(autoKey));
  const [guopinBusy, setGuopinBusy] = useState(false);
  const [guopinError, setGuopinError] = useState("");
  const [alerts, enable] = useState(() => {
    const granted = window.Notification?.permission === "granted";
    const previous = localStorage.getItem(alertKey);
    const enabled = (key) =>
      granted &&
      (localStorage.getItem(alertKey + ":" + key) ?? previous) === "on";
    return { outlook: enabled("outlook"), guopin: enabled("guopin") };
  });
  const [now, tick] = useState(Date.now);
  const run = useRef(new Set()),
    ready = !!state;
  function schedule(source) {
    const value = source ? { source, email: config.email } : {};
    localStorage.setItem(autoKey, JSON.stringify(value));
    setAuto(value);
  }
  async function sync(source, manual = true) {
    const account = mailboxOf({ source });
    if (run.current.has(account)) return;
    run.current.add(account);
    const pending = account === "guopin" ? setGuopinBusy : setBusy;
    const report = account === "guopin" ? setGuopinError : setError;
    pending(true);
    report("");
    try {
      const data = await call(source, "sync");
      const expected = source === "guopin" ? guopin?.email : config.email;
      if (!expected || data.email !== expected || !Array.isArray(data.messages))
        throw Error("求职账号已变更，请刷新页面核实后再同步。");
      const mails = data.messages
        .map((m) => readMessage(m, source))
        .filter(Boolean);
      let added = 0;
      if (mails.length)
        await mutate((s) => {
          const next = saveMails(s, mails);
          added = next.mail.length - (s.mail?.length || 0);
          return next;
        });
      if (source === "guopin") {
        setGuopin({
          email: data.email,
          updated: data.updated,
          count: data.messages.length,
        });
        receiveGuopin(receivingGuopin, data.updated);
        if (manual || added)
          notify(
            added ? "已导入 " + added + " 封国聘邮件摘要" : "没有新增国聘邮件",
          );
        return;
      }
      if (source === "digest") {
        if (receiving) receiveDigest(true, digest.updated);
        if (manual || added)
          notify(
            added
              ? "已导入 " + added + " 封 Outlook 摘要"
              : "摘要已存在，未重复添加",
          );
        return;
      }
      const record = {
        source,
        email: data.email,
        at: Date.now(),
        added,
        truncated: data.truncated,
      };
      localStorage.setItem(lastKey, JSON.stringify(record));
      setLast(record);
      if (manual || added) notify("已同步求职邮件，新增 " + added + " 封");
    } catch (e) {
      report(e.message);
      if (!manual) {
        if (source === "guopin") receiveGuopin(false);
        else if (source === "digest") receiveDigest(false);
        else schedule("");
        notify(
          (account === "guopin" ? "国聘" : "Outlook / Gmail") +
            " 自动同步已暂停，请检查连接。",
          true,
        );
      }
    } finally {
      pending(false);
      run.current.delete(account);
    }
  }
  async function check() {
    try {
      const data = await call("gmail", "status");
      setConfig(data);
    } catch (e) {
      try {
        const data = await call("outlook", "status");
        setConfig({ email: data.email });
      } catch {
        setError(e.message);
      }
    }
  }
  useEffect(() => {
    if (!ready || !import.meta.env.DEV) return;
    check();
    const refresh = () =>
      call("outlook", "status")
        .then((s) => {
          setDigest(s.digest);
          setGuopin(s.guopin || null);
        })
        .catch(() => {});
    refresh();
    window.addEventListener("focus", refresh);
    const timer =
      (receiving || receivingGuopin) &&
      setInterval(() => {
        if (!document.hidden) refresh();
      }, 60000);
    return () => {
      window.removeEventListener("focus", refresh);
      if (timer) clearInterval(timer);
    };
  }, [ready, receiving, receivingGuopin]);
  useEffect(() => {
    if (
      ready &&
      receivingGuopin &&
      !guopinBusy &&
      guopin?.updated &&
      guopin.count > 0 &&
      (!sameAccount || guopin.updated !== domestic.updated)
    )
      sync("guopin", false);
  }, [
    ready,
    receivingGuopin,
    guopinBusy,
    guopin?.email,
    guopin?.updated,
    guopin?.count,
    sameAccount,
    domestic.updated,
  ]);
  useEffect(() => {
    if (
      receiving &&
      !busy &&
      digest?.updated &&
      digest.updated !== summary.updated &&
      saved(digestKey).email === config.email
    )
      sync("digest", false);
  }, [receiving, busy, digest?.updated, summary.updated]);
  useEffect(() => {
    if (!config.pending) return;
    const poll = setInterval(async () => {
      try {
        const data = await call("gmail", "status");
        if (data.pending) return;
        clearInterval(poll);
        setConfig(data);
        if (data.connected) sync("gmail");
      } catch (e) {
        clearInterval(poll);
        setConfig((c) => ({ ...c, pending: false }));
        setError(e.message);
      }
    }, 2000);
    return () => clearInterval(poll);
  }, [config.pending]);
  async function connect() {
    setError("");
    const popup = window.open("about:blank", "_blank");
    if (!popup) {
      setError("请允许弹出 Google 授权窗口。");
      return;
    }
    popup.opener = null;
    try {
      const { url, ...data } = await call("gmail", "connect");
      if (new URL(url).origin !== "https://accounts.google.com")
        throw Error("授权地址无效。");
      popup.location.replace(url);
      setConfig(data);
    } catch (e) {
      popup.close();
      setError(e.message);
    }
  }
  async function disconnect() {
    schedule("");
    try {
      setConfig(await call("gmail", "disconnect"));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  const automatic =
    config.email &&
    config.email === auto.email &&
    ["outlook", "gmail"].includes(auto.source)
      ? auto.source
      : "";
  useEffect(() => {
    if (!automatic) return;
    const update = () => {
      const old = saved(lastKey);
      if (
        !document.hidden &&
        saved(autoKey).source === automatic &&
        (old.source !== automatic || Date.now() - old.at >= interval)
      )
        sync(automatic, false);
    };
    update();
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [automatic, config.email]);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (
      (!alerts.outlook && !alerts.guopin) ||
      !state ||
      window.Notification?.permission !== "granted"
    )
      return;
    const items = agenda(state).filter(
      (row) => row.mail && alerts[mailboxOf(row.mail)] && !row.uncertain,
    );
    const fresh = [];
    for (const item of items) {
      const delta = Date.parse(sortTime(item.at)) - now;
      if (delta > 86400000 || delta < -900000) continue;
      const key = [
        "of-mail",
        item.id,
        item.at,
        delta <= 0 ? 0 : delta <= 3600000 ? 1 : 24,
      ].join(":");
      if (!localStorage.getItem(key)) fresh.push({ key, item });
    }
    if (!fresh.length) return;
    try {
      const notice = new Notification(
        "OfferFlow · " + fresh.length + " 项求职安排临近",
        {
          body:
            fresh[0].item.label +
            " · " +
            fresh[0].item.at.replace("T", " ") +
            "，打开工作台核对。",
          tag: "of-mail",
        },
      );
      notice.onclick = () => {
        window.focus();
        window.location.hash = "plan";
        notice.close();
      };
      fresh.forEach(({ key }) => localStorage.setItem(key, "1"));
    } catch {}
  }, [now, alerts, state?.mail]);
  async function toggleAlerts(account) {
    const on = !alerts[account];
    if (
      on &&
      (!window.Notification ||
        (await Notification.requestPermission()) !== "granted")
    ) {
      notify("通知未获授权。可在网页权限中允许通知，或将安排导入日历。", true);
      return;
    }
    localStorage.setItem(alertKey + ":" + account, on ? "on" : "off");
    enable((previous) => ({ ...previous, [account]: on }));
  }
  return {
    config,
    digest,
    receiving,
    receiveDigest,
    guopin,
    guopinBusy,
    guopinError,
    receivingGuopin,
    receiveGuopin,
    automatic,
    alerts,
    schedule,
    sync,
    connect,
    disconnect,
    toggleAlerts,
    busy,
    error,
    now,
    last:
      last.at && last.email === config.email
        ? { ...last, time: localTime(last.at).replace("T", " ") }
        : null,
  };
}
