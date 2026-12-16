import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";

const role = process.env.PI_FACTORY_ROLE!;
const prompt = await new Promise<string>((resolve) => {
  let text = "";
  process.stdin.on("data", (chunk) => (text += chunk)).on("end", () => resolve(text));
});
appendFileSync(process.env.FAKE_LOG!, `${role}${prompt.includes("This task is in progress") ? " resumed" : ""}\n`);
const ref = Number(/task #(\d+)/.exec(prompt)?.[1]);
const call = (method: string, params: object) =>
  JSON.parse(execFileSync("tasqx", ["api"], { input: JSON.stringify({ tasqx: "1", id: "1", method, params }), encoding: "utf8" })).result;

const title = ref ? call("task.get", { ref }).title : "";

let report: object = { findings: [] };
if (role === "builder") {
  if (title.startsWith("Shared")) await new Promise((resolve) => setTimeout(resolve, 300));
  const fixing = prompt.includes("# Problems to solve");
  writeFileSync(title.startsWith("Shared") ? "shared.txt" : `file-${ref}.txt`, title === "Hopeless" || (title === "Flawed" && !fixing) ? "bad\n" : `good ${ref}\n`);
  for (const check of call("task.get", { ref }).checks) call("check.set", { ref, check_id: check.id, state: "passed", evidence: "ran it" });
  const blocked = title === "Vague" && !prompt.includes("Decision from the user");
  report = { status: blocked ? "blocked" : "done", summary: `made file ${ref}`, question: "which one?", extras: ref === 1 ? ["Tidy the docs"] : [], rejected: [] };
} else if (prompt.includes("+bad")) {
  report = { findings: [{ severity: "blocking", location: "file.txt:1", problem: "bad content", evidence: "it says bad", violates: "it works", occurs: "normal use" }, { severity: "blocking", location: "x", problem: "hypothetical", evidence: "none", violates: "it works", occurs: "unusual input" }] };
}
const emit = (event: object) => console.log(JSON.stringify(event));
emit({ type: "message_end", message: { role: "assistant", provider: "fake", model: role, content: [], usage: { input: 10, output: 5, cacheRead: 2, cacheWrite: 1 } } });
emit({ type: "tool_execution_end", toolName: "report", isError: false, result: { details: report } });
