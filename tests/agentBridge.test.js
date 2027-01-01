import { expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { runAI } from "../journeyAI";
import { agents } from "../src/agents";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));

it("enforces the selected specialist's data scope and web access in the local bridge", async () => {
  const calls = [];
  spawn.mockImplementation((_, args, { cwd }) => {
    const child = new EventEmitter();
    child.stdin = new EventEmitter();
    child.stdin.end = (message) => {
      const schema = JSON.parse(readFileSync(join(cwd, "schema.json"), "utf8"));
      calls.push({ args, message, schema });
      const result = Object.fromEntries(
        schema.required.map((k) => [k, k === "citations" ? [] : "mock"]),
      );
      writeFileSync(join(cwd, "answer.json"), JSON.stringify(result));
      child.emit("close", 0);
    };
    return child;
  });
  for (const agent of Object.values(agents)) {
    for (const [kind, task] of Object.entries(agent.tasks)) {
      await runAI(kind, {
        company: "Example",
        role: "Analyst",
        profile: "private-profile",
        resume: "private-resume",
        lessons: "private-lesson",
        mail: "private-mail",
      });
      const { args, message, schema } = calls.at(-1);
      expect(args).toContain(
        kind === "research" ? 'web_search="live"' : 'web_search="disabled"',
      );
      expect(message).toContain(agent.name);
      if (["story", "correspondence", "rewrite", "compose", "prepare", "apply", "strategy", "audit"].includes(kind)) {
        expect(message).toContain("进取型");
        expect(message).toContain("独立选材");
      }
      expect(message).not.toContain("private-mail");
      expect(message.includes("private-profile")).toBe(
        ["fit", "strategy", "prepare", "audit", "compose","story"].includes(kind),
      );
      expect(message.includes("private-resume")).toBe(
        ["apply", "practice", "interview", "audit"].includes(kind),
      );
      expect(message.includes("private-lesson")).toBe(
        ["practice", "interview"].includes(kind),
      );
      expect(schema.required).toEqual(
        kind === "prepare" ? [...task.output, "citations"] : task.output,
      );
    }
  }
  await expect(runAI("unregistered", {})).rejects.toThrow();
  expect(calls).toHaveLength(16);
});
