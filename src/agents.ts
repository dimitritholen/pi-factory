import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config } from "./config.ts";
import { exec } from "./exec.ts";
import type { Report, Role } from "./reports.ts";
import type { Usage } from "./tasqx.ts";
import { frontmatter, list } from "./text.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

export interface AgentRun<R extends Role> {
  report: Report<R>;
  usage: Usage;
  model: string;
}

export interface AgentRequest<R extends Role> {
  role: R;
  prompt: string;
  cwd: string;
  model: string;
  config: Config;
  signal: AbortSignal;
  budget?: number;
  onUsage: (usage: Usage, model: string) => Promise<void>;
}

function piCommand(): [string, string[]] {
  const script = process.argv[1];
  if (script && !script.startsWith("/$bunfs/") && existsSync(script)) return [process.execPath, [script]];
  return /^(node|bun)(\.exe)?$/.test(basename(process.execPath)) ? ["pi", []] : [process.execPath, []];
}

export function agentArgs(role: Role, model: string, extensions: string[]): { args: string[]; tasqx: string[] } {
  const path = join(HERE, "..", "agents", `${role}.md`);
  const { data, body } = frontmatter(readFileSync(path, "utf8"));
  const tasqx = list(data.tasqx);
  const tools = [...list(data.tools), "report", ...tasqx.map((tool) => `mcp__factory__${tool}`)];
  const args = ["--mode", "json", "-p", "--no-session", "-ne", "-ns", "-np"];
  if (tasqx.length > 0) args.push("-e", "builtin:mcp");
  for (const extension of [join(HERE, "child.ts"), ...extensions]) args.push("-e", extension);
  args.push("--tools", tools.join(","), "--model", model, "--append-system-prompt", body);
  if (!/:(off|minimal|low|medium|high|xhigh|max)$/.test(model)) args.push("--thinking", data.thinking);
  return { args, tasqx };
}

export async function runAgent<R extends Role>(request: AgentRequest<R>): Promise<AgentRun<R>> {
  const { role, config } = request;
  const { args, tasqx } = agentArgs(role, request.model, config.extensions);
  const { LINEAR_API_KEY: _, ...env } = process.env;
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let model = request.model;
  let report: Report<R> | undefined;
  let error = "";
  let buffer = "";

  const onLine = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.type === "message_end" && event.message.role === "assistant") {
      const message = event.message;
      usage.input += message.usage.input;
      usage.output += message.usage.output;
      usage.cacheRead += message.usage.cacheRead;
      usage.cacheWrite += message.usage.cacheWrite;
      model = `${message.provider}/${message.model}`;
      error = message.errorMessage ?? "";
    }
    if (event.type === "tool_execution_end" && event.toolName === "report" && !event.isError) report = event.result.details;
  };

  const timeout = AbortSignal.timeout(config.timeoutMinutes * 60_000);
  const [command, prefix] = piCommand();
  let stderr = "";
  try {
    const result = await exec(command, [...prefix, ...args], {
      cwd: request.cwd,
      input: request.prompt,
      signal: AbortSignal.any([request.signal, timeout]),
      env: {
        ...env,
        PI_FACTORY_ROLE: role,
        PI_FACTORY_TASQX: tasqx.join(","),
        PI_FACTORY_CONTEXT: String(config.contextTokens),
        PI_FACTORY_BUDGET: String(request.budget ?? ""),
      },
      onStdout: (chunk) => {
        const lines = (buffer + chunk).split("\n");
        buffer = lines.pop()!;
        lines.forEach(onLine);
      },
    });
    stderr = result.stderr;
  } catch (cause) {
    if (timeout.aborted) throw new Error(`${role} ran longer than ${config.timeoutMinutes} minutes`);
    throw cause;
  } finally {
    await request.onUsage(usage, model);
  }
  if (!report) throw new Error(`${role} (${model}) ended without a report: ${error || stderr.trim().slice(-500) || "no error given"}`);
  return { report, usage, model };
}
