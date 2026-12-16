import { exec } from "./exec.ts";

export interface Check {
  id: string;
  body: string;
  state: "open" | "passed" | "failed";
  evidence: string | null;
}

export interface Annotation {
  id: string;
  body: string;
}

export interface Task {
  short_id: number;
  title: string;
  status: string;
  priority: string | null;
  tags: string[];
  depends_on: number[];
  budget_tokens: number | null;
}

export interface TaskDetail extends Task {
  checks: Check[];
  annotations: Annotation[];
  first_annotation: Annotation | null;
  fresh_tokens: number;
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export const ESCALATED = "factory-escalated";
export const SKIPPED = "factory-skipped";
export const LEASE = "4h";

export class TasqxError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class Tasqx {
  readonly project: string;
  readonly actor: string;

  constructor(project: string) {
    this.project = project;
    this.actor = `pi-factory:${project}`;
  }

  async call<T = Record<string, unknown>>(method: string, params: object): Promise<T> {
    const request = JSON.stringify({ tasqx: "1", id: "1", method, params });
    const { stdout, stderr } = await exec("tasqx", ["api"], { input: request });
    if (!stdout) throw new TasqxError("internal", stderr.trim());
    const response = JSON.parse(stdout);
    if (!response.ok) throw new TasqxError(response.error.code, `tasqx ${method}: ${response.error.message}`);
    return response.result;
  }

  async ensureProject(): Promise<void> {
    await this.call("project.create", { name: this.project }).catch((error) => {
      if (error.code !== "conflict") throw error;
    });
  }

  async list(filter: string): Promise<Task[]> {
    const fields = ["short_id", "title", "status", "priority", "tags", "depends_on", "budget_tokens"];
    const params = { filter: `project:${this.project} ${filter}`, actor: this.actor, fields, sort: ["-urgency"], limit: 10_000 };
    return (await this.call<{ tasks: Task[] }>("task.list", params)).tasks;
  }

  workable(): Promise<Task[]> {
    return this.list(`@working -${ESCALATED} -${SKIPPED}`);
  }

  get(ref: number): Promise<TaskDetail> {
    return this.call("task.get", { ref });
  }

  async brief(ref: number): Promise<string> {
    const { code, stdout, stderr } = await exec("tasqx", ["--no-daemon", "brief", String(ref)], {
      env: { ...process.env, NO_COLOR: "1" },
    });
    if (code !== 0) throw new TasqxError("internal", stderr.trim());
    return stdout.trim();
  }

  async claim(ref: number): Promise<boolean> {
    try {
      await this.call("task.claim", { ref, actor: this.actor, lease: LEASE });
    } catch (error) {
      if ((error as TasqxError).code === "conflict") return false;
      throw error;
    }
    await this.call("task.start", { ref, actor: this.actor, keep: true });
    return true;
  }

  async release(ref: number): Promise<void> {
    await this.call("task.stop", { ref, actor: this.actor });
    await this.call("task.release", { ref, actor: this.actor });
  }

  async annotate(ref: number, body: string): Promise<void> {
    await this.call("annotation.add", { ref, body });
  }

  async tag(ref: number, tag: string): Promise<void> {
    await this.call("tag.add", { ref, tags: [tag] });
  }

  async untag(ref: number, tag: string): Promise<void> {
    await this.call("tag.remove", { ref, tags: [tag] });
  }

  async propose(title: string, discoveredFrom: number): Promise<void> {
    await this.call("task.add", { title, project: this.project, status: "triage", discovered_from: discoveredFrom });
  }

  async addTokens(ref: number, role: string, model: string, usage: Usage, key: string): Promise<void> {
    await this.call("token.add", {
      ref,
      tool: `pi-factory:${role}`,
      model,
      input_tokens: usage.input,
      output_tokens: usage.output,
      cache_read_tokens: usage.cacheRead,
      cache_creation_tokens: usage.cacheWrite,
      source: "self-report",
      confidence: "medium",
      idempotency_key: key,
    });
  }

  async complete(ref: number, branch: string, sha: string, model: string, summary: string): Promise<void> {
    await this.call("task.done", { ref, actor: this.actor, tool: "pi-factory", model });
    await this.call("git.event", { event: "merged", task: ref, branch, sha });
    await this.annotate(ref, summary);
  }

  async remember(title: string, body: string, source: string): Promise<void> {
    const { docs } = await this.call<{ docs: { id: string; source: string | null }[] }>("memory.list", { project: this.project });
    const existing = docs.find((doc) => doc.source === source);
    if (existing) await this.call("memory.update", { id: existing.id, title, body });
    else await this.call("memory.add", { title, body, source, project: this.project });
  }
}
