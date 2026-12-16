import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { type Config, loadConfig } from "./config.ts";
import { exec } from "./exec.ts";
import { Factory } from "./factory.ts";
import { Repo } from "./git.ts";
import { findSource, importPlan } from "./sources/index.ts";
import type { Plan } from "./sources/source.ts";

const INSTALL_TASQX =
  "pi-factory needs tasqx. Install it with `brew install dimitritholen/tasqx/tasqx`, or see https://github.com/dimitritholen/tasqx#quick-start, then run /reload.";
const ACTIONS = ["start", "status", "pause", "resume", "stop", "skip", "retry", "final"];
const USAGE = `/factory start <source> [--fast|--full] [--yes] · status · pause · resume · stop · skip <id> · retry <id> [answer] · final`;

const tasqxInstalled = () => exec("tasqx", ["--version"]).then(() => true, () => false);

export function describePlan(plan: Plan): string {
  return plan.tasks
    .filter((task) => !task.closed)
    .map((task, index) => {
      const depends = task.dependsOn.map((key) => plan.tasks.find((other) => other.key === key)?.title ?? key);
      return [
        `${index + 1}. ${task.title}${task.priority ? ` [${task.priority}]` : ""}`,
        ...task.checks.map((check) => `   - ${check}`),
        ...(depends.length > 0 ? [`   after: ${depends.join(", ")}`] : []),
      ].join("\n");
    })
    .join("\n");
}

export default async function factoryExtension(pi: ExtensionAPI) {
  let factory: Factory | null = null;

  if (await tasqxInstalled()) {
    pi.registerMcpServer("tasqx", {
      command: "tasqx",
      args: ["mcp", "serve", "--scope", "write"],
      description: "The backlog, memory and token record of pi-factory",
    });
  }

  const say = (text: string, ctx: ExtensionContext) => {
    if (ctx.hasUI) pi.sendMessage({ customType: "factory", content: text, display: true }, { triggerTurn: false });
    else console.log(text);
  };

  async function open(ctx: ExtensionContext): Promise<Factory> {
    if (factory?.active) return factory;
    if (!(await tasqxInstalled())) throw new Error(INSTALL_TASQX);
    if (!ctx.model) throw new Error("select a model first");
    const root = await Repo.root(ctx.cwd);
    if (factory) {
      factory.config = loadConfig(root, ctx.isProjectTrusted());
      return factory;
    }
    factory = new Factory(root, loadConfig(root, ctx.isProjectTrusted()), `${ctx.model.provider}/${ctx.model.id}`, {
      progress: (lines) => ctx.ui.setWidget("factory", lines.length > 0 ? lines : undefined),
      message: (text) => say(text, ctx),
    });
    await factory.tasqx.ensureProject();
    return factory;
  }

  async function start(text: string, mode: Config["mode"] | null, yes: boolean, ctx: ExtensionContext): Promise<string> {
    if (factory?.active) return "The factory is already running.";
    const current = await open(ctx);
    if (mode) current.config = { ...current.config, mode };
    const spec = text || current.config.source;
    if (!spec) throw new Error(`Say where the work is. ${USAGE}`);
    const { source, target } = findSource(spec);
    const ask = async (question: string) => (ctx.hasUI ? ctx.ui.input("The brief leaves this open", question) : undefined);
    const plan = await source.load(target, { root: current.repo.root, plan: (brief, path) => current.plan(brief, path, ask) });
    const overview = describePlan(plan);
    if (!yes) {
      if (!ctx.hasUI) return `${overview}\n\nNothing started. Add --yes to start without a confirmation.`;
      if (!(await ctx.ui.confirm(`Start on ${plan.tasks.filter((task) => !task.closed).length} task(s)?`, overview))) return "Nothing imported.";
    }
    const { added, updated, closed } = await importPlan(current.tasqx, source, plan);
    const imported = `Imported from ${source.id} ${target}: ${added} added, ${updated} updated, ${closed} closed.`;
    if (ctx.hasUI) return `${imported} ${await launch(current, ctx)}`;
    say(imported, ctx);
    return launch(current, ctx);
  }

  async function launch(current: Factory, ctx: ExtensionContext): Promise<string> {
    const run = current.start();
    if (ctx.hasUI) {
      run.catch((error) => say(`Factory stopped: ${error.message}`, ctx));
      return "The factory is running. /factory status shows where it is.";
    }
    await run;
    return "";
  }

  async function handle(action: string, rest: string, ctx: ExtensionContext): Promise<string> {
    if (action === "start") {
      const flags = new Set(rest.match(/--(fast|full|yes)\b/g));
      const mode = flags.has("--fast") ? "fast" : flags.has("--full") ? "full" : null;
      return start(rest.replace(/--(fast|full|yes)\b/g, "").trim(), mode, flags.has("--yes"), ctx);
    }
    const current = await open(ctx);
    const [id, ...words] = rest.split(/\s+/);
    const ref = Number(id.replace("#", ""));
    if ((action === "skip" || action === "retry") && !ref) throw new Error(`${action} needs a task number`);
    switch (action) {
      case "status":
        return current.summary();
      case "pause":
        current.paused = true;
        return "Pausing: running tasks finish, no new ones start.";
      case "resume":
        current.paused = false;
        return launch(current, ctx);
      case "stop":
        await current.stop();
        return "Stopped. Unfinished tasks are back in the backlog.";
      case "skip":
        await current.skip(ref);
        return `#${ref} is skipped. /factory retry ${ref} brings it back.`;
      case "retry":
        await current.retry(ref, words.join(" "));
        return launch(current, ctx);
      case "final":
        await current.finalGate();
        return "";
      default:
        return USAGE;
    }
  }

  pi.registerCommand("factory", {
    description: "Work through tasks from markdown, a brief or Linear",
    getArgumentCompletions: (prefix) => ACTIONS.filter((action) => action.startsWith(prefix)).map((action) => ({ value: action, label: action })),
    handler: async (args, ctx) => {
      const [action, ...rest] = args.trim().split(/\s+/);
      try {
        const answer = await handle(action, rest.join(" "), ctx);
        if (answer) say(answer, ctx);
      } catch (error) {
        say(`Factory: ${(error as Error).message}`, ctx);
      }
    },
  });

  pi.registerTool({
    name: "factory",
    label: "Factory",
    description:
      "Control the software factory, which works through a backlog with its own subagents, one commit per task. Actions: start (rest: where the work is, such as './tasks/*.md', 'brief docs/brief.md', 'linear project X'), status, pause, resume, stop, skip (rest: task number), retry (rest: task number and the answer of the user), final (run the full test gate).",
    promptSnippet: "Start and steer the software factory on a backlog of tasks",
    promptGuidelines: [
      "Use factory when the user points at a source of tasks to work through, or asks about the factory. Do not implement factory tasks yourself, and do not answer an escalated task's question on the user's behalf: ask the user, then pass the answer with factory retry.",
    ],
    parameters: Type.Object({
      action: Type.Union(ACTIONS.map((action) => Type.Literal(action))),
      rest: Type.Optional(Type.String()),
    }),
    async execute(_id, params, _signal, _onUpdate, ctx) {
      const text = await handle(params.action, params.rest ?? "", ctx);
      return { content: [{ type: "text", text: text || "Done." }], details: {} };
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    if (!(await tasqxInstalled())) ctx.ui.notify(INSTALL_TASQX, "warning");
  });

  pi.on("session_shutdown", () => factory?.stop());
}
