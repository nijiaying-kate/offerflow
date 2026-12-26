import { bloomBridge } from "./bloomBridge.js";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default defineConfig(({ command, mode }) => {
  const file = new URL("./config/candidate_profile.json", import.meta.url);
  const defaults = {};
  if (command === "serve" && mode === "development" && existsSync(file)) {
    const local = JSON.parse(readFileSync(file, "utf8"));
    for(const key of ["keywords","exclude"]) defaults[key]=Array.isArray(local[key])?local[key].filter(x=>typeof x==="string"&&x.trim()):[];
    if(Number.isFinite(local.minimum_salary)) defaults.minimum_salary=local.minimum_salary;
  }
  return {
  define: { "import.meta.env.EXPERIENCE_DEFAULTS": JSON.stringify(defaults) },
  plugins: [react(), {
    name: "local-candidate-profile",
    configureServer(server) {
      bloomBridge(server);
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
