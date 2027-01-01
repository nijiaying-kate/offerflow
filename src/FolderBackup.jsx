import { useEffect, useState } from "react";
import { liveQuery } from "dexie";
import { db, listVersions, saveVersion, versionData } from "./storage";
import { writeVerified, verifyFile, backupsIn, fileSize } from "./folderIO";
const folderKey = "backup-folder";
const readFolder = () => db.workspace.get(folderKey);
const mode = { mode: "readwrite" };
async function mirror(info, entry) {
  const current = await readFolder();
  if (!current || info.token !== current.token || current.synced === entry.id)
    return;
  if ((await current.handle.queryPermission(mode)) !== "granted")
    throw Error("文件夹权限已失效，请在设置与数据中重新授权。");
  const data = await versionData(entry.id);
  const result = await writeVerified(current.handle, entry, data);
  await db.transaction("rw", db.workspace, async () => {
    const now = await readFolder();
    if (now?.token === info.token)
      await db.workspace.put({ ...now, synced: entry.id, last: result });
  });
}
export function useBackupFolder(ready, notify) {
  const [folder, set] = useState(null),
    [problem, fail] = useState("");
  useEffect(() => {
    if (!ready) return;
    let pending = Promise.resolve(),
      disposed = false;
    const sub = liveQuery(async () => ({
      folder: await readFolder(),
      versions: await listVersions(),
    })).subscribe({
      next: ({ folder, versions }) => {
        set(folder || null);
        if (!folder) {
          fail("");
          return;
        }
        const latest = versions[0];
        if (!latest || folder.synced === latest.id) {
          fail("");
          return;
        }
        pending = pending
          .then(async () => {
            if (disposed) return;
            const run = () => mirror(folder, latest);
            if (navigator.locks)
              await navigator.locks.request("offerflow-folder", run);
            else await run();
          })
          .catch((e) => {
            const message = "独立备份未完成 · " + e.message;
            fail(message);
            notify(message, true);
          });
      },
      error: () => fail("无法读取本地备份目录配置。"),
    });
    return () => {
      disposed = true;
      sub.unsubscribe();
    };
  }, [ready]);
  return { folder, problem };
}
export default function FolderBackup({ config, restore }) {
  const { folder, problem } = config;
  const [busy, lock] = useState(false),
    [files, list] = useState([]),
    [notice, say] = useState("");
  useEffect(() => {
    list([]);
  }, [folder?.token]);
  async function run(fn) {
    lock(true);
    say("");
    try {
      await fn();
    } catch (e) {
      if (e.name !== "AbortError") say(e.message);
    } finally {
      lock(false);
    }
  }
  async function connect() {
    const parent = await window.showDirectoryPicker(mode);
    const handle = await parent.getDirectoryHandle("OfferFlow Backups", {
      create: true,
    });
    const latest = (await listVersions())[0];
    await db.workspace.put({
      id: folderKey,
      handle,
      token: crypto.randomUUID(),
      synced: latest?.id,
    });
    try {
      await saveVersion();
    } catch (e) {
      if (!latest && !(await db.workspace.get("main")))
        say("文件夹已连接。可读取历史文件，首次保存工作区时会自动备份。");
      else throw e;
    }
  }
  async function verify(file) {
    const { state } = await verifyFile(file);
    say(
      "校验通过 · " +
        state.jobs.length +
        " 个岗位、" +
        state.resumes.length +
        " 份简历、" +
        (state.mail?.length || 0) +
        " 封邮件。工作区未改动。",
    );
  }
  return (
    <section className="p3 folderBackup">
      <h3>独立文件夹备份</h3>
      <p>
        连接后会在所选目录的 OfferFlow Backups
        中保存当前工作区和之后的新版本。每次写入后重新读取并校验。文件未加密，含个人资料，请选用私有目录。断开连接、清除工作区均保留外部文件。
      </p>
      {problem && <p role="alert">{problem}</p>}
      {folder ? (
        <>
          <strong>已连接 · {folder.handle.name}</strong>
          <small>
            {folder.last
              ? "上次校验通过 · " + new Date(folder.last.stamp).toLocaleString() + (folder.last.size?" · "+fileSize(folder.last.size):"")
              : "等待首次校验"}
          </small>
          <div className="p2row">
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (
                    (await folder.handle.requestPermission(mode)) !== "granted"
                  )
                    throw Error("未获文件夹权限");
                  await saveVersion();
                })
              }
            >
              授权并立即备份
            </button>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (
                    (await folder.handle.requestPermission({
                      mode: "read",
                    })) !== "granted"
                  )
                    throw Error("无法读取目录");
                  const rows = await backupsIn(folder.handle);
                  list(rows);
                  if (!rows.length) say("没有找到独立备份文件。");
                })
              }
            >
              查看文件夹版本
            </button>
            <button
              disabled={busy}
              onClick={() => run(() => db.workspace.delete(folderKey))}
            >
              断开备份目录
            </button>
          </div>
          {files.length > 0 && (
            <div className="p2list">
              {files.map((f) => (
                <div className="p2row" key={f.name}>
                  <small>
                    {new Date(f.stamp).toLocaleString()} · {f.name.slice(-11)}
                  </small>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => verify(await f.handle.getFile()))
                    }
                  >
                    校验文件
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const file = await f.handle.getFile();
                        await restore(file);
                      })
                    }
                  >
                    预览恢复
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      ) : window.showDirectoryPicker ? (
        <button disabled={busy} onClick={() => run(connect)}>
          选择私有目录并启用自动备份
        </button>
      ) : (
        <p>此浏览器不支持目录授权，请使用完整导出并手动校验文件。</p>
      )}
      <label>
        仅校验备份文件
        <input
          type="file"
          accept=".json"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = "";
            if (file) run(() => verify(file));
          }}
        />
      </label>
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
