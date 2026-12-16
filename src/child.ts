import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { blockedCommand, outside } from "./guard.ts";
import { REPORTS, type Role } from "./reports.ts";

const WRAP_UP =
  "This context is nearly full. Stop now and call report with status \"handoff\": what is done, what is left, and what you learned that the next builder would otherwise have to find out again.";

export default function child(pi: ExtensionAPI) {
  const role = process.env.PI_FACTORY_ROLE as Role;
  const tasqxTools = (process.env.PI_FACTORY_TASQX ?? "").split(",").filter(Boolean);
  const contextLimit = Number(process.env.PI_FACTORY_CONTEXT);
  const tokenLimit = Number(process.env.PI_FACTORY_BUDGET) || Infinity;
  let reported = false;
  let reminded = false;
  let wrappingUp = false;
  let freshTokens = 0;

  if (tasqxTools.length > 0) {
    pi.registerMcpServer("factory", {
      command: "tasqx",
      args: ["mcp", "serve", "--scope", "write"],
      exposure: "hidden",
      toolExposure: Object.fromEntries(tasqxTools.map((tool) => [tool, "direct" as const])),
    });
  }

  pi.registerTool({
    name: "report",
    label: "Report",
    description: "Hand your result to the factory. Your last action, always on its own: the session ends after it.",
    promptSnippet: "Hand your result to the factory and end the session",
    parameters: REPORTS[role],
    async execute(_id, params) {
      reported = true;
      return { content: [{ type: "text", text: "Received." }], details: params, terminate: true };
    },
  });

  pi.on("tool_call", (event, ctx) => {
    const input = event.input as { command?: string; path?: string };
    if (event.toolName === "bash" && input.command) {
      const reason = blockedCommand(input.command);
      if (reason) return { block: true, reason: `Blocked: ${reason}. If the task cannot be done without it, report status "blocked".` };
    }
    if ((event.toolName === "edit" || event.toolName === "write") && input.path && outside(ctx.cwd, input.path)) {
      return { block: true, reason: "Blocked: that path is outside this task's worktree." };
    }
  });

  pi.on("turn_end", (event, ctx) => {
    if (role !== "builder" || event.message.role !== "assistant") return;
    const { input, output, cacheWrite } = event.message.usage;
    freshTokens += input + output + cacheWrite;
    const full = (ctx.getContextUsage()?.tokens ?? 0) > contextLimit || freshTokens > tokenLimit;
    if (!full || wrappingUp || reported) return;
    wrappingUp = true;
    pi.sendUserMessage(WRAP_UP, { deliverAs: "steer" });
  });

  pi.on("agent_before_settle", (event) => {
    if (reported || reminded) return;
    reminded = true;
    return {
      entries: [...event.entries, { type: "custom_message", customType: "factory", content: "Finish by calling the report tool.", display: false }],
      continue: true,
    };
  });
}
