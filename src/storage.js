import { platformPrefs, replacePrefs } from "./workspacePrefs";
import { accumulate } from "./daily";
import Dexie from "dexie";
import { blankState, sameData, stateSchema, today, parseBackup } from "./model";

export const db = new Dexie("offerflow");
db.version(1).stores({ workspace: "id" });
export async function workspaceId() {
  return (await db.workspace.get("workspace-id"))?.value || "original";
}
export async function readState() {
  return decode(await db.workspace.get("main"));
}
function decode(row) {
  return row ? stateSchema.parse(row.data) : blankState();
}
function withoutRatings(state) {
  return JSON.stringify({
    ...state,
    jobs: state.jobs.map((j) => {
      if (!j.r_agent) return j;
      const { analysis, analysis_hash, ...rest } = j.r_agent;
      return { ...j, r_agent: rest };
    }),
  });
}
const historyKey = "history-index";
export async function listVersions() {
  return (await db.workspace.get(historyKey))?.entries || [];
}
async function snapshot(current, reason, entries) {
  entries ??= await listVersions();
  const day = today();
  if (
    reason === "daily" &&
    entries.some((x) => x.day === day && x.reason === "daily")
  )
    return;
  const id = "version-" + crypto.randomUUID();
  const info = {
    id,
    day,
    at: new Date().toISOString(),
    reason,
    jobs: current.jobs.length,
    resumes: current.resumes.length,
    mail: current.mail?.length || 0,
  };
  const usage = await readUsage(),platforms=await readPlatformUsage();
  const all = [info, ...entries];
  let prefs;
  // A malformed device setting must never prevent ordinary edits or a rollback.
  try {
    prefs = platformPrefs();
  } catch {
    info.preferencesSkipped = true;
  }
  await db.workspace.put({ id, data: current, usage, prefs, platforms });
  await db.workspace.put({ id: historyKey, entries: all.slice(0, 7) });
  for (const expired of all.slice(7)) await db.workspace.delete(expired.id);
}
export function saveVersion(reason = "manual") {
  return db.transaction("rw", db.workspace, async () => {
    const entries = await listVersions();
    if (
      reason === "daily" &&
      entries.some(
        (x) => x.day === today() && x.reason === "daily",
      )
    )
      return;
    const row = await db.workspace.get("main");
    if (!row || (reason === "daily" && row.cleared)) {
      if (reason === "manual") throw Error("还没有可备份的数据");
      return;
    }
    await snapshot(row.data, reason, entries);
  });
}
export async function versionData(id) {
  if (!(await listVersions()).some((x) => x.id === id))
    throw Error("该版本已过期，请刷新后重试");
  const row = await db.workspace.get(id);
  if (!row) throw Error("该版本不存在");
  return {
    app: "OfferFlow",
    exported_at: new Date().toISOString(),
    data: {
      ...row.data,
      daily_usage: row.usage,
      platform_usage:row.platforms,
      platform_preferences: row.prefs,
    },
  };
}
export async function changeState(
  transform,
  {
    ratingsOnly = false,
    replaceUsage,
    platformUsage,
    clearHistory = false,
    checkpoint,
    restoreId,
    expectedWorkspace,
    preferences,
  } = {},
) {
  let undo;
  try {
    return await db.transaction("rw", db.workspace, async () => {
      if (
        expectedWorkspace !== undefined &&
        expectedWorkspace !== (await workspaceId())
      )
        throw Error("工作区已清除或恢复，本次旧操作未写入。");
      const row = await db.workspace.get("main");
      const current = decode(row);
      if (restoreId) {
        const restored = parseBackup(
          JSON.stringify(await versionData(restoreId)),
        );
        transform = () => restored;
        replaceUsage = restored.daily_usage || {};
        platformUsage=restored.platform_usage;
        preferences = restored.platform_preferences;
      }
      if (clearHistory) {
        const entries = await listVersions();
        await db.workspace.bulkDelete([
          historyKey,
          "backup-folder",
          "before-rescore",
          ...entries.map((x) => x.id),
        ]);
      } else if (replaceUsage !== undefined || checkpoint) {
        await snapshot(
          current,
          replaceUsage !== undefined ? "restore" : checkpoint,
        );
      }
      const before = ratingsOnly && withoutRatings(current);
      if (ratingsOnly)
        await db.workspace.put({ id: "before-rescore", data: current });
      // Zod passes arbitrary analysis objects through by reference. Isolate them
      // so in-place transforms cannot change the pre-edit snapshot or fool equality.
      for (const job of current.jobs)
        if (job.r_agent?.analysis && typeof job.r_agent.analysis === "object")
          job.r_agent.analysis = structuredClone(job.r_agent.analysis);
      const next = stateSchema.parse(transform(current));
      if (!ratingsOnly && replaceUsage === undefined) {
        let requested;
        for (const job of next.jobs) {
          if (job.r_agent?.observed !== "requested" || job.requested_at) continue;
          requested ??= new Set(row?.data.jobs.filter(j => j.r_agent?.observed === "requested").map(j => j.id));
          if (!requested.has(job.id)) job.requested_at = new Date().toISOString();
        }
      }
      if (!clearHistory && replaceUsage === undefined && !checkpoint) {
        await snapshot(row?.data || next, "daily");
        if (!ratingsOnly && row && !row.cleared && sameData(row.data, next)) return next;
      }
      if (replaceUsage !== undefined)
        await db.workspace.put({
          id: "daily-usage",
          days: replaceUsage,
          platforms:platformUsage||{},
          until: Date.now(),
        });
      await db.workspace.put({ id: "main", data: next, cleared: clearHistory });
      if (clearHistory || replaceUsage !== undefined) {
        await db.workspace.put({
          id: "workspace-id",
          value: crypto.randomUUID(),
        });
        undo = replacePrefs(preferences, clearHistory);
      }
      if (ratingsOnly && withoutRatings(await readState()) !== before)
        throw new Error("Non-rating data changed; rescore rolled back.");
      return next;
    });
  } catch (error) {
    undo?.();
    throw error;
  }
}

export async function readUsage() {
  return (await db.workspace.get("daily-usage"))?.days || {};
}
export async function readPlatformUsage(){
 return (await db.workspace.get("daily-usage"))?.platforms||{}
}
export function recordUsage(start, end, source, workspace) {
  return db.transaction("rw", db.workspace, async () => {
    if(workspace!==undefined&&workspace!==await workspaceId())return;
    const usage = (await db.workspace.get("daily-usage")) || {
      id: "daily-usage",
      days: {},
    };
    await db.workspace.put(accumulate(usage, start, end,source));
  });
}
