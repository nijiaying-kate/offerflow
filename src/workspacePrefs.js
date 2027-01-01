import { z } from "zod";

// Only explicitly supported, portable preferences can cross the backup boundary.
const plan = (country) =>
  z.object({
    country: z.literal(country),
    days: z.number().int().nonnegative(),
    limit: z.number().int().positive(),
    type: z.string(),
    work: z.string(),
    level: z.string(),
    easy: z.boolean(),
    groups: z.array(z.object({ term: z.string(), enabled: z.boolean() })),
    exclude: z.string(),
    companies: z.string(),
  });
const schema = z
  .object({
    "offerflow.linkedin.plans.v1": z.object({ JP: plan("JP"), CN: plan("CN") }),
    "ragent-conditions": z
      .object({
        technical: z.boolean(),
        weekend: z.boolean(),
        holidays: z.boolean(),
        permanent: z.boolean(),
      })
      .partial(),
    "ragent-preferences": z.record(z.string(), z.string()),
    journeyBase: z.string(),
  })
  .partial()
  .strict();
const keys = Object.keys(schema.shape);
export function validatePrefs(value) {
  return schema.parse(value);
}
export function platformPrefs() {
  const result = {};
  for (const key of keys) {
    const raw = localStorage.getItem(key);
    if (raw !== null)
      result[key] = key === "journeyBase" ? raw : JSON.parse(raw);
  }
  return validatePrefs(result);
}

const deviceKeys = new Set([
  "offerflow.taskMeter",
  "offerflow:guopin-summary",
  "offerflow:summary",
  "offerflow:auto-mail",
  "offerflow:last-mail",
  "offerflow:mail-alerts",
  "offerflow:mail-alerts:guopin",
  "offerflow:mail-alerts:outlook",
  "offerflow-shortlist",
  "offerflow-ragent-profile",
  "finance-last-search",
  "precision-full-ids",
  "precision-snapshot-time",
  "ragent-full-ids",
  "ragent-snapshot-time",
  "offerflow-filtered-last-search",
  "offerflow.lastExport",
]);
const cache =
  /^(?:precision-(?:summary|new)-\d{4}-\d\d-\d\d$|ragent-(?:summary|new)-\d{4}-\d\d-\d\d$|ragent-star-\d+$|of-mail:|flow:.*:\d{4}-\d\d-\d\dT|offerflow\.material-draft\.)/;
export function clearTabProgress() {
  sessionStorage.removeItem("offerflow.focus.today");
  sessionStorage.removeItem("flowTarget");
}

// Stage the browser-side change at the end of the database transaction.
// Restore the exact previous strings if storage is full or the transaction aborts.
export function replacePrefs(prefs, clear) {
  const updates = new Map();
  if (prefs !== undefined || clear) {
    const values = clear ? {} : validatePrefs(prefs);
    for (const key of keys)
      updates.set(
        key,
        values[key] === undefined
          ? null
          : key === "journeyBase"
            ? values[key]
            : JSON.stringify(values[key]),
      );
  }
  if (clear) {
    for (const key of Object.keys(localStorage))
      if (deviceKeys.has(key) || cache.test(key)) updates.set(key, null);
    // Ignore cached extension search results generated before this reset.
    updates.set("precision-snapshot-time", String(Date.now()));
    // A configured local Guopin digest normally opts in on first launch.
    updates.set("offerflow:guopin-summary", JSON.stringify({ paused: true }));
    const appearance = "offerflow.appearance.v1";
    if (localStorage.getItem(appearance)) {
      let view = {};
      try {
        view = JSON.parse(localStorage.getItem(appearance)) || {};
      } catch {}
      updates.set(
        appearance,
        JSON.stringify({ theme: view.theme, illustration: view.illustration }),
      );
    }
  }
  const previous = new Map(
    [...updates.keys()].map((k) => [k, localStorage.getItem(k)]),
  );
  function apply(entries) {
    for (const key of entries.keys()) localStorage.removeItem(key);
    for (const [key, value] of entries)
      if (value !== null) localStorage.setItem(key, value);
  }
  try {
    apply(updates);
  } catch (error) {
    apply(previous);
    throw error;
  }
  return () => apply(previous);
}
