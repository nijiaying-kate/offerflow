import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import { existsSync, readFileSync } from "node:fs";

export default defineConfig(({ command, mode }) => {
  const file = new URL("./config/candidate_profile.json", import.meta.url);
  const defaults = {};
  if (command === "serve" && mode === "development" && existsSync(file)) {
    const local = JSON.parse(readFileSync(file, "utf8"));
    for (const key of ["full_time_fintech_years", "academic_ai_research_years"]) {
      if (Number.isFinite(local[key])) defaults[key] = local[key];
    }
  }
  return {
  define: { "import.meta.env.EXPERIENCE_DEFAULTS": JSON.stringify(defaults) },
  plugins: [react()],
  test: { include: ["tests/**/*.test.js"] },
  };
});
