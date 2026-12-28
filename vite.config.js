import {bloomBridge} from "./bloomBridge.js"
import {journeyAI} from "./journeyAI.js"
import {readPosting} from "./posting.js"
import { homedir } from "node:os";
import { join } from "node:path";
import { skills } from "./src/resumeSkillTask.js";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default defineConfig(({ command, mode }) => {
  const file = new URL("./config/candidate_profile.json", import.meta.url);
  const defaults = {};
  const localSkills = command === "serve" && mode === "development"
    ? Object.keys(skills).filter(id => existsSync(join(process.env.CODEX_HOME || join(homedir(), ".codex"), "skills", id, "SKILL.md")))
    : null;
  if (command === "serve" && mode === "development" && existsSync(file)) {
    const local = JSON.parse(readFileSync(file, "utf8"));
    defaults.resume_rules = local.resume_rules;
    for (const key of ["full_time_fintech_years", "academic_ai_research_years"]) {
      if (Number.isFinite(local[key])) defaults[key] = local[key];
    }
  }
  return {
  define: { "import.meta.env.LOCAL_RESUME_SKILLS": JSON.stringify(localSkills), "import.meta.env.EXPERIENCE_DEFAULTS": JSON.stringify(defaults) },
  plugins: [react(), {
    name: "local-candidate-profile",
    configureServer(server) {
      bloomBridge(server)
      server.middlewares.use("/_journeyAI",journeyAI)
      server.middlewares.use("/_posting",readPosting)
      const path = fileURLToPath(file);
      server.watcher.add(path);
      server.watcher.on("all", (event, changed) => {
        if (changed === path && ["change", "add", "unlink"].includes(event)) server.restart();
      });
    },
  }],
  test: { include: ["tests/**/*.test.js"] },
  };
});
