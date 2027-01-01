import { useState, useEffect } from "react";
import { liveQuery } from "dexie";
import {
  saveVersion,
  listVersions,
  versionData,
  db,
  readUsage,readPlatformUsage,
  readState,
} from "./storage";
import { download, today } from "./model";
import { ArrowDownToLine } from "lucide-react";
import { Button } from "./components";
import { fileSize, limitMiB, prepareBackup } from "./folderIO";
import { platformPrefs } from "./workspacePrefs";

async function currentBackup() {
  const data = await db.transaction("r", db.workspace, async () => ({
    ...(await readState()),
    daily_usage: await readUsage(),
    platform_usage:await readPlatformUsage(),
    platform_preferences: platformPrefs(),
  }));
  return { app: "OfferFlow", exported_at: new Date().toISOString(), data };
}

export function FullBackup({ state, notify }) {
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState("");
  const [last, setLast] = useState(() =>
    localStorage.getItem("offerflow.lastExport"),
  );
  useEffect(() => {
    let active = true;
    Promise.all([readUsage(),readPlatformUsage()])
      .then(([daily_usage,platform_usage]) => {
        if (!active) return;
        const bytes = new Blob([
          JSON.stringify({
            ...state,
            daily_usage,platform_usage,
            platform_preferences: platformPrefs(),
          }),
        ]).size;
        setSize(fileSize(bytes));
      })
      .catch(() => {
        if (active) setSize("无法估算，请检查平台偏好");
      });
    return () => {
      active = false;
    };
  }, [state]);
  async function save() {
    setBusy(true);
    try {
      const { text, size } = prepareBackup(await currentBackup());
      download(text, "offerflow-backup-" + today() + ".json");
      const stamp = new Date().toLocaleString() + " · " + fileSize(size);
      setLast(stamp);
      try {
        localStorage.setItem("offerflow.lastExport", stamp);
      } catch {}
      notify("已通过恢复校验并开始下载，请确认文件已保存。");
    } catch (error) {
      notify(
        "未导出，工作区未改动。" +
          (error.name === "ZodError"
            ? "请检查平台偏好和工作区格式。"
            : error.message),
        true,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        预计大小 {size || "计算中…"} · 单个 JSON 文件上限 {limitMiB}{" "}
        MB，导出前会校验能否恢复。{last && "上次生成并校验 · " + last}
      </p>
      <Button
        icon={ArrowDownToLine}
        variant="primary"
        disabled={busy}
        onClick={save}
      >
        {busy ? "正在校验…" : "导出完整备份"}
      </Button>
    </>
  );
}
const reasons = {
  daily: "每日自动",
  manual: "手动保存",
  restore: "恢复前",
  delete: "删除前",
};
export default function Versions({ mutate, notify, confirm }) {
  const [versions, set] = useState([]),
    [busy, lock] = useState(false);
  useEffect(() => {
    const sub = liveQuery(listVersions).subscribe({
      next: set,
      error: () => notify("无法读取历史版本", true),
    });
    return () => sub.unsubscribe();
  }, []);
  async function save(row) {
    lock(true);
    try {
      if (row)
        download(
          prepareBackup(await versionData(row.id)).text,
          "offerflow-" + row.day + "-" + row.id.slice(-6) + ".json",
        );
      else {
        await saveVersion();
        notify("已保存本地版本");
      }
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="p2 versions">
      <h3>本地历史版本 · {versions.length}/7</h3>
      <p>
        每日首次打开已有工作区或当日首次保存时自动留档。恢复和删除岗位、素材、简历或周报前也会留档。仅保留最近
        7 份，清除工作区或浏览器数据会一并删除。重要版本请导出到其他位置。
      </p>
      <button disabled={busy} onClick={() => save()}>
        立即保存版本
      </button>
      {versions.map((row) => (
        <div key={row.id} className="p2row">
          <div>
            <strong>
              {reasons[row.reason]} · {new Date(row.at).toLocaleString()}
            </strong>
            <small>
              {row.jobs} 个岗位 · {row.resumes} 份简历 · {row.mail} 封邮件
              {row.preferencesSkipped && " · 未包含平台偏好"}
            </small>
          </div>
          <button disabled={busy} onClick={() => save(row)}>
            导出版本
          </button>
          <button
            onClick={() =>
              confirm({
                title: "恢复本地版本？",
                body:
                  "将用 " +
                  new Date(row.at).toLocaleString() +
                  " 的数据替换当前工作区和使用记录。版本中如有平台偏好将一并恢复。恢复前会保存当前版本。",
                action: "确认恢复版本",
                onConfirm: async () => {
                  await mutate(null, { restoreId: row.id });
                  notify("已恢复本地版本");
                },
              })
            }
          >
            恢复版本
          </button>
        </div>
      ))}
    </div>
  );
}
