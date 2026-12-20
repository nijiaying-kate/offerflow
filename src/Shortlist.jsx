import { useEffect, useState } from "react";

// Keep membership local. Job details and actions use the ordinary R-Agent records.
export function useShortlist() {
  const key = "offerflow-shortlist";
  const [list, setList] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    fetch("/private/shortlist.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!Array.isArray(data?.rows)) return;
        const snapshot = {
          name: data.name,
          date: data.date,
          rows: data.rows.map(({ id, group, observed }) => ({
            id,
            group,
            observed,
          })),
        };
        setList(snapshot);
        localStorage.setItem(key, JSON.stringify(snapshot));
      })
      .catch(() => {});
  }, []);
  return list;
}
