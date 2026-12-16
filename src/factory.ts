import { runAgent } from "./agents.ts";
import type { Config } from "./config.ts";
import { exec } from "./exec.ts";
import { ConflictError, Repo } from "./git.ts";
import { builderPrompt, decision, plannerPrompt, reviewerPrompt, scoutPrompt } from "./prompts.ts";
import type { Report, Role } from "./reports.ts";
import { reviewDepth } from "./risk.ts";
import { syncSource } from "./sources/index.ts";
import type { Plan } from "./sources/source.ts";
import { ESCALATED, SKIPPED, type Task, type TaskDetail, Tasqx } from "./tasqx.ts";
import { slug } from "./text.ts";

const MAX_HANDOFFS = 3;
const SMALL_REPO = 40;
const NOTHING_LEFT = "no workable tasks left";

type Finding = Report<"reviewer">["findings"][number];

class Escalation extends Error {}

interface Running {
  task: Task;
  stage: string;
  files: string[];
  done: Promise<void>;
}

export interface Reporter {
  progress(lines: string[]): void;
  message(text: string): void;
}

export const family = (model: string) => /claude|gpt|gemini|deepseek|qwen|kimi|glm|grok|mistral|llama/i.exec(model)?.[0].toLowerCase() ?? model.split("/")[0];

export class Factory {
  readonly tasqx: Tasqx;
  readonly repo: Repo;
  config: Config;
  paused = false;
  private readonly sessionModel: string;
  private readonly reporter: Reporter;
  private readonly running = new Map<number, Running>();
  private readonly conflicted = new Set<number>();
  private readonly scouted = new Map<number, Report<"scout"> | null>();
  private abort = new AbortController();
  private loop: Promise<void> | null = null;
  private finished = 0;
  private escalations = 0;
  private tokens = 0;
  private stopReason = "";

  constructor(root: string, config: Config, sessionModel: string, reporter: Reporter) {
    this.config = config;
    this.tasqx = new Tasqx(config.project);
    this.repo = new Repo(root, config.project, config.link);
    this.sessionModel = sessionModel;
    this.reporter = reporter;
  }

  get active(): boolean {
    return this.loop !== null;
  }

  private model(role: keyof Config["models"]): string {
    const { models } = this.config;
    if (role === "lightReviewer") return models.lightReviewer ?? models.scout ?? this.model("reviewer");
    if (role === "reviewer") return models.reviewer ?? this.model("builder");
    return models[role] ?? this.sessionModel;
  }

  private agent<R extends Role>(role: R, prompt: string, cwd: string, options: { task?: number; model?: string; budget?: number } = {}) {
    const { task } = options;
    return runAgent({
      role,
      prompt,
      cwd,
      model: options.model ?? this.model(role),
      config: this.config,
      signal: this.abort.signal,
      budget: options.budget,
      onUsage: async (usage, model) => {
        this.tokens += usage.input + usage.output + usage.cacheWrite;
        if (task && usage.output > 0) await this.tasqx.addTokens(task, role, model, usage, crypto.randomUUID());
      },
    });
  }

  async plan(brief: string, path: string, ask: (question: string) => Promise<string | undefined>): Promise<Plan> {
    let { report } = await this.agent("planner", plannerPrompt(brief, path), this.repo.root);
    if (report.questions.length > 0) {
      const answers: string[] = [];
      for (const question of report.questions) {
        const answer = await ask(question);
        if (!answer) throw new Error(`the brief leaves this open:\n${report.questions.map((item) => `- ${item}`).join("\n")}`);
        answers.push(`- ${question}\n  ${answer}`);
      }
      ({ report } = await this.agent("planner", plannerPrompt(`${brief}\n\n## Answers from the user\n\n${answers.join("\n")}`, path), this.repo.root));
    }
    return {
      tasks: report.tasks.map((task) => ({ ...task, key: `${path}#${task.key}`, body: task.description, dependsOn: task.dependsOn.map((key) => `${path}#${key}`), closed: false })),
      ...(report.background && { background: { title: `Background: ${path}`, body: report.background, source: path } }),
    };
  }

  start(): Promise<void> {
    if (!this.loop) {
      this.abort = new AbortController();
      this.paused = false;
      this.finished = this.escalations = this.tokens = 0;
      this.stopReason = "";
      this.loop = this.run().finally(() => {
        this.loop = null;
        this.render();
      });
    }
    return this.loop;
  }

  async stop(): Promise<void> {
    this.paused = true;
    this.abort.abort();
    await this.loop;
  }

  private async run(): Promise<void> {
    await this.repo.prepareBranch();
    try {
      this.stopReason = (await this.work()) || NOTHING_LEFT;
    } catch (error) {
      this.abort.abort();
      await Promise.allSettled([...this.running.values()].map((entry) => entry.done));
      throw error;
    }
    if (this.stopReason === NOTHING_LEFT && this.finished > 0 && this.config.commands.final) await this.finalGate();
    this.reporter.message(await this.summary());
  }

  private async work(): Promise<string> {
    while (true) {
      const stop = this.paused ? "paused" : this.limitReached();
      if (!stop) await this.startTasks();
      if (this.running.size === 0) return stop;
      await Promise.race([...this.running.values()].map((entry) => entry.done));
    }
  }

  private limitReached(): string {
    const { stop } = this.config;
    if (this.escalations >= stop.escalations) return `stopped after ${this.escalations} escalations`;
    if (stop.tasks !== null && this.finished + this.escalations + this.running.size >= stop.tasks) return `stopped at the limit of ${stop.tasks} tasks`;
    if (stop.tokens !== null && this.tokens >= stop.tokens) return `stopped at the limit of ${stop.tokens} tokens`;
    return "";
  }

  private async startTasks(): Promise<void> {
    for (const task of await this.tasqx.workable()) {
      if (this.running.size >= this.config.parallel || this.paused || this.limitReached()) return;
      if (this.running.has(task.short_id)) continue;
      const known = this.scouted.get(task.short_id);
      if (known !== undefined && !this.independent(known)) continue;
      if ([...this.running.values()].some((entry) => entry.files.length === 0)) return;
      if (!(await this.tasqx.claim(task.short_id))) continue;
      const branch = `task/${task.short_id}-${slug(task.title, 40)}`;
      const entry: Running = { task, stage: "scouting", files: [], done: Promise.resolve() };
      let cwd = "";
      try {
        cwd = await this.repo.addWorktree(`task-${task.short_id}`);
        if (!this.scouted.has(task.short_id)) this.scouted.set(task.short_id, await this.scout(task, cwd));
      } catch (error) {
        await this.escalate(task, branch, cwd, error as Error);
        continue;
      }
      const scouted = this.scouted.get(task.short_id) ?? null;
      entry.files = scouted?.files.map((file) => file.path) ?? [];
      if (!this.independent(scouted)) {
        await this.repo.removeWorktree(cwd);
        await this.tasqx.release(task.short_id);
        continue;
      }
      this.running.set(task.short_id, entry);
      entry.done = this.process(entry, branch, cwd).finally(() => {
        this.running.delete(task.short_id);
        this.render();
      });
    }
  }

  private independent(scouted: Report<"scout"> | null): boolean {
    const files = scouted?.files.map((file) => file.path) ?? [];
    return [...this.running.values()].every((other) => files.length > 0 && other.files.length > 0 && !files.some((file) => other.files.includes(file)));
  }

  private async scout(task: Task, cwd: string): Promise<Report<"scout"> | null> {
    const detail = await this.tasqx.get(task.short_id);
    const text = `${detail.title}\n${detail.first_annotation?.body.replace(/^Source: .*/, "") ?? ""}`;
    const words = text.split(/[\s`"'(),:]+/).map((word) => word.replace(/[.;]+$/, ""));
    const tracked = await this.repo.trackedFiles();
    const named = tracked.filter((file) => words.includes(file));
    if (named.length > 0) return { files: named.map((path) => ({ path, why: "named in the task" })), notes: "" };
    if (this.config.mode === "fast" || (this.config.mode === "auto" && tracked.length <= SMALL_REPO)) return null;
    return (await this.agent("scout", scoutPrompt(await this.tasqx.brief(task.short_id)), cwd, { task: task.short_id })).report;
  }

  private async process(entry: Running, branch: string, cwd: string): Promise<void> {
    const { task } = entry;
    const stage = (text: string) => {
      entry.stage = text;
      this.render();
    };
    try {
      await this.sync(task, "started", `Started by pi-factory as task #${task.short_id}.`);
      const { resumed } = await this.repo.startBranch(cwd, branch);
      if (this.config.commands.setup) await this.command(this.config.commands.setup, cwd, "setup");

      let problems: string[] = [];
      let review = "";
      for (let round = 0; ; round++) {
        const built = await this.build(task, cwd, problems, resumed && round === 0, stage);
        const diff = await this.repo.diff(cwd);
        if (diff.files.length === 0) throw new Escalation(`The builder changed nothing. It says: ${built.summary}`);

        const { depth, why } = reviewDepth(this.config.mode, task.title, diff);
        if (depth === "skip") {
          review = `review skipped (${why})`;
        } else {
          const model = this.model(depth === "light" ? "lightReviewer" : "reviewer");
          stage(`reviewing (${depth}: ${why})`);
          const detail = await this.tasqx.get(task.short_id);
          const result = await this.agent("reviewer", reviewerPrompt(detail, diff, problems, built.rejected), cwd, { task: task.short_id, model });
          const same = family(result.model) === family(this.model("builder")) ? ", same model family as the builder" : "";
          review = `${depth} review by ${result.model}${same} (${why})`;
          const format = (finding: Finding) => `${finding.location}: ${finding.problem} (${finding.evidence})`;
          const isBlocking = (finding: Finding) => finding.severity === "blocking" && finding.violates.trim() !== "" && finding.occurs !== "unusual input";
          problems = result.report.findings.filter(isBlocking).map((finding) => `${format(finding)} Violates: ${finding.violates}`);
          const minor = result.report.findings.filter((finding) => !isBlocking(finding)).map((finding) => `- ${format(finding)}`);
          if (minor.length > 0) await this.tasqx.annotate(task.short_id, `Review notes, not acted on:\n${minor.join("\n")}`);
          if (problems.length > 0) {
            if (round < this.config.reviewRounds) continue;
            const rebuttal = built.rejected.length > 0 ? `\n\nThe builder disputes:\n${built.rejected.map((item) => `- ${item}`).join("\n")}` : "";
            throw new Escalation(`Blocking findings remain after ${round} fix round(s), ${review}:\n${problems.map((item) => `- ${item}`).join("\n")}${rebuttal}`);
          }
        }

        stage("committing");
        for (const extra of built.extras) await this.tasqx.propose(extra, task.short_id);
        await this.ship(task, branch, cwd, built.summary, review, diff.lines);
        return;
      }
    } catch (error) {
      if (error instanceof ConflictError && !this.conflicted.has(task.short_id)) await this.startOver(task, branch, cwd);
      else await this.escalate(task, branch, cwd, error as Error);
    }
  }

  private async startOver(task: Task, branch: string, cwd: string): Promise<void> {
    this.conflicted.add(task.short_id);
    this.scouted.set(task.short_id, null);
    await this.repo.removeWorktree(cwd);
    await this.repo.deleteBranch(branch);
    await this.tasqx.release(task.short_id);
    this.reporter.message(`#${task.short_id} ${task.title} conflicts with a task that landed first; it runs again on its own.`);
  }

  private async build(task: Task, cwd: string, problems: string[], resumed: boolean, stage: (text: string) => void): Promise<Report<"builder">> {
    let resume = resumed;
    let open = problems;
    let gateRetried = false;
    for (let handoffs = 0; ; ) {
      stage(open.length > 0 ? "fixing" : resume ? `building (context ${handoffs + 1})` : "building");
      const detail = await this.tasqx.get(task.short_id);
      const budget = detail.budget_tokens ? detail.budget_tokens - detail.fresh_tokens : undefined;
      if (budget !== undefined && budget <= 0) throw new Escalation(`The token budget of ${detail.budget_tokens} is spent.`);
      const prompt = builderPrompt({
        task: detail,
        brief: await this.tasqx.brief(task.short_id),
        config: this.config,
        scouted: this.scouted.get(task.short_id) ?? null,
        resume,
        problems: open,
      });
      const { report } = await this.agent("builder", prompt, cwd, { task: task.short_id, budget });
      if (report.status === "blocked") throw new Escalation(`The builder is blocked: ${report.question ?? report.summary}`);
      if (report.status === "handoff") {
        if (++handoffs > MAX_HANDOFFS) throw new Escalation(`The task did not fit in ${MAX_HANDOFFS + 1} contexts; split it.`);
        await this.tasqx.annotate(task.short_id, `Handoff: ${report.summary}`);
        resume = true;
        continue;
      }
      stage("checking");
      const failures = await this.gate(task, cwd);
      if (failures.length === 0) return report;
      if (gateRetried) throw new Escalation(`The work does not pass its own gate:\n${failures.map((item) => `- ${item}`).join("\n")}`);
      gateRetried = true;
      open = failures;
    }
  }

  private async gate(task: Task, cwd: string): Promise<string[]> {
    const detail: TaskDetail = await this.tasqx.get(task.short_id);
    const failures = detail.checks
      .filter((check) => check.state !== "passed" || !check.evidence)
      .map((check) => `Check "${check.body}" is ${check.state === "passed" ? "passed without evidence" : `${check.state}: ${check.evidence ?? "no evidence"}`}`);
    const { check } = this.config.commands;
    if (check) {
      const result = await exec("sh", ["-c", check], { cwd, signal: this.abort.signal });
      if (result.code !== 0) failures.push(`\`${check}\` fails:\n${(result.stdout + result.stderr).slice(-3000)}`);
    }
    return failures;
  }

  private async command(command: string, cwd: string, name: string): Promise<void> {
    const { code, stdout, stderr } = await exec("sh", ["-c", command], { cwd, signal: this.abort.signal });
    if (code !== 0) throw new Escalation(`The ${name} command \`${command}\` fails:\n${(stdout + stderr).slice(-2000)}`);
  }

  private async ship(task: Task, branch: string, cwd: string, summary: string, review: string, lines: number): Promise<void> {
    await this.repo.commit(cwd, `${task.title} (#${task.short_id})\n\n${summary}\n\nTask: ${task.short_id}`);
    const sha = await this.repo.integrate(cwd, branch);
    await this.tasqx.complete(task.short_id, branch, sha, this.model("builder"), `${summary}\n\nReview: ${review}`);
    this.finished++;
    await this.repo.removeWorktree(cwd);
    await this.repo.deleteBranch(branch);
    if (this.config.push) await this.repo.push();
    const url = this.config.push ? await this.repo.commitUrl(sha) : null;
    await this.sync(task, "done", `${summary}\n\nCommit: ${url ?? `${sha.slice(0, 10)} on ${this.repo.branch}`}`);
    this.reporter.message(`✔ #${task.short_id} ${task.title}: ${sha.slice(0, 7)}, ${lines} lines, ${review}`);
  }

  private async escalate(task: Task, branch: string, cwd: string, error: Error): Promise<void> {
    const stopped = this.abort.signal.aborted;
    if (cwd) {
      await this.repo.park(cwd, `WIP: ${task.title} (#${task.short_id})`);
      await this.repo.removeWorktree(cwd);
    }
    const { status } = await this.tasqx.get(task.short_id);
    if (status === "done") {
      this.reporter.message(`#${task.short_id} ${task.title} is done, but: ${error.message}`);
      return;
    }
    await this.tasqx.release(task.short_id);
    if (stopped) return;
    this.escalations++;
    await this.tasqx.tag(task.short_id, ESCALATED);
    await this.tasqx.annotate(task.short_id, `Escalated: ${error.message}`);
    this.reporter.message(
      `✋ #${task.short_id} ${task.title} needs you.\n\n${error.message}\n\nWork so far: branch ${branch}. Continue with /factory retry ${task.short_id} <your answer>, or /factory skip ${task.short_id}.`,
    );
    await this.sync(task, "escalated", `pi-factory stopped on this task and needs a decision.\n\n${error.message}`);
  }

  private async sync(task: Task, event: "started" | "done" | "escalated", note: string): Promise<void> {
    await syncSource(task, event, note).catch((error) => this.reporter.message(`Could not update the source of #${task.short_id}: ${error.message}`));
  }

  async finalGate(): Promise<void> {
    const { final, setup } = this.config.commands;
    if (!final) throw new Error("commands.final is not configured");
    const cwd = await this.repo.addWorktree("final");
    try {
      if (setup) await this.command(setup, cwd, "setup");
      const { code, stdout, stderr } = await exec("sh", ["-c", final], { cwd });
      this.reporter.message(code === 0 ? `Final gate passed: \`${final}\`` : `Final gate FAILED: \`${final}\`\n\n${(stdout + stderr).slice(-3000)}`);
    } finally {
      await this.repo.removeWorktree(cwd);
    }
  }

  async skip(ref: number): Promise<void> {
    if (this.running.has(ref)) throw new Error(`#${ref} is running; use /factory stop first`);
    await this.tasqx.tag(ref, SKIPPED);
  }

  async retry(ref: number, guidance: string): Promise<void> {
    const { tags } = await this.tasqx.get(ref);
    for (const tag of [ESCALATED, SKIPPED]) if (tags.includes(tag)) await this.tasqx.untag(ref, tag);
    if (guidance) await this.tasqx.annotate(ref, decision(guidance));
    this.escalations = Math.max(0, this.escalations - 1);
  }

  async summary(): Promise<string> {
    const label = (tasks: Task[]) => tasks.map((task) => `#${task.short_id}`).join(" ");
    const [done, open, escalated, skipped, proposals] = await Promise.all([
      this.tasqx.list("status:done"),
      this.tasqx.list(`status:pending -${ESCALATED} -${SKIPPED}`),
      this.tasqx.list(`status:pending +${ESCALATED}`),
      this.tasqx.list(`status:pending +${SKIPPED}`),
      this.tasqx.list("status:triage"),
    ]);
    const state = this.stopReason || (this.paused ? "pausing" : this.active ? "running" : "idle");
    const lines = [
      `Factory ${this.config.project}: ${state}`,
      `done ${done.length}, open ${open.length}, waiting for you ${escalated.length} ${label(escalated)}, skipped ${skipped.length}, proposals ${proposals.length}`,
      ...[...this.running.values()].map((entry) => `▶ #${entry.task.short_id} ${entry.task.title}: ${entry.stage}`),
      `${this.finished} done and ${this.escalations} escalated this run, ${Math.round(this.tokens / 1000)}k fresh tokens. Work is on ${this.repo.branch}.`,
    ];
    if (!this.config.models.reviewer) lines.push("No second model configured: reviews run on the builder's model in a fresh context (set models.reviewer).");
    return lines.join("\n");
  }

  private render(): void {
    this.reporter.progress([...this.running.values()].map((entry) => `▶ #${entry.task.short_id} ${entry.task.title}: ${entry.stage}`));
  }
}
