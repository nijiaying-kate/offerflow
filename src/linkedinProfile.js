import { scoreLinkedIn } from "./linkedinScore";
import { explainJob } from "./linkedinEvidence";
const defaults = import.meta.env.DEV
  ? Object.values(
      import.meta.glob("../private/linkedin-defaults.json", {
        eager: true,
        import: "default",
      }),
    )[0] || {}
  : {};
export const applicationPolicy = {
  floor: defaults.salaryFloorJP,
  online: defaults.onlineVersions,
  max: defaults.maxRequiredYears,
  wording: defaults.approximateExperience,
};
const key = "offerflow.linkedin.plans.v1";
export function loadPlans() {
  const result = {};
  for (const country of ["JP", "CN"]) {
    const terms = defaults[country] || [];
    result[country] = {
      country,
      days: 7,
      limit: 50,
      type: "F",
      work: "",
      level: "",
      easy: false,
      groups: terms.map((term, i) => ({ term, enabled: i < 4 })),
      exclude: "",
      companies: "",
    };
  }
  try {
    return JSON.parse(localStorage.getItem(key)) || result;
  } catch {
    return result;
  }
}
export const savePlans = (plans) =>
  localStorage.setItem(key, JSON.stringify(plans));
export function planForSearch(p, full) {
  const split = (s) =>
    s
      .split(/[,，\n]/)
      .map((x) => x.trim())
      .filter(Boolean);
  return {
    ...p,
    days: full ? 0 : p.days,
    groups: [
      ...new Set(
        p.groups
          .filter((g) => g.enabled)
          .map((g) => g.term.trim())
          .filter(Boolean),
      ),
    ],
    exclude: split(p.exclude),
    companies: split(p.companies),
  };
}
export function conflictsWithFullTime(role, plan) {
  return (
    plan?.type === "F" &&
    /\bintern(?:ship)?s?\b|インターン|实习|實習|アルバイト|\bpart[ -]time\b|兼职/i.test(
      role.normalize("NFKC"),
    )
  );
}

export function experienceHint(jd) {
  const alternatives = [];
  for (const line of jd.normalize("NFKC").split(/[\n。；;！]/)) {
    for (const m of line.matchAll(
      /(?<![\d.])(\d{1,2})(?:\s*[-~–—至到]\s*\d{1,2})?\+?\s*(?:years?\b|年(?:以上|及以上)?)/gi,
    )) {
      const minimum = Number(m[1]);
      if (!minimum || minimum > 30) continue;
      const prefix = line.slice(Math.max(0, m.index - 45), m.index);
      const suffix = line.slice(
        m.index + m[0].length,
        m.index + m[0].length + 60,
      );
      if (
        /(?:preferred|歓迎|优先|尚可)/i.test(
          prefix.slice(-15) + suffix.slice(0, 36),
        )
      )
        continue;
      if (
        !/(?:experience|実務|経験|经验|工作|从事|開発|研发|职业)/i.test(
          prefix + suffix,
        )
      )
        continue;
      if (
        /(?:history|founded|established|創業|設立|历史|成立|沿革|周年)/i.test(
          prefix + suffix,
        )
      )
        continue;
      alternatives.push({ minimum, label: m[0] });
    }
  }
  return alternatives.sort((a, b) => a.minimum - b.minimum)[0];
}

export function rateJob(j, plan, profile = defaults) {
  const role = j.role.normalize("NFKC").toLowerCase(),
    text = role + " " + (j.linkedin_jd || "").normalize("NFKC").toLowerCase();
  const hits = (terms, source = text) => [
    ...new Set(
      (terms || []).filter((t) =>
        source.includes(t.normalize("NFKC").toLowerCase()),
      ),
    ),
  ];
  const focus = hits(profile.focus),
    related = hits(profile.adjacent),
    skills = hits(profile.verifiedTools || profile.skills);
  const group = hits(
    plan.groups
      .filter((g) => g.enabled)
      .map((g) => g.term.trim())
      .filter(Boolean),
    role,
  );
  const years = experienceHint(
    (j.linkedin_jd || "").split(
      /preferred qualifications|nice to have|歓迎条件|优先条件|加分项/i,
    )[0],
  );
  const mismatch = conflictsWithFullTime(role, plan);
  const senior = /principal|director|head of|部長|总监|负责人/.test(role);
  const { fit, gap, evidence } = explainJob(j, {
    years,
    mismatch,
    senior,
    skills,
    group,
  });
  if (!evidence)
    return {
      fit,
      gap,
      grade: "?",
      score: 0,
      gradeType: "",
      reason: "缺少 JD，暂不评级",
    };
  const analysis = scoreLinkedIn({
    role,
    evidence,
    skills,
    related,
    focus,
    mismatch,
    senior,
    years,
  });
  return { fit, gap, ...analysis };
}
