import type { Task, Tasqx } from "../tasqx.ts";
import { slug } from "../text.ts";
import { brief } from "./brief.ts";
import { linear } from "./linear.ts";
import { markdown } from "./markdown.ts";
import type { Plan, Source, SourceEvent } from "./source.ts";

const SOURCES: Source[] = [linear, brief, markdown];

export function findSource(text: string): { source: Source; target: string } {
  for (const source of SOURCES) {
    const target = source.match(text);
    if (target) return { source, target };
  }
  throw new Error(`I can't tell where the work is from "${text}". Try: ./tasks, ./tasks/*.md, brief docs/brief.md, or linear project <name>`);
}

const tagFor = (source: Source, key: string) => `src-${source.id}-${slug(key)}`;

export async function importPlan(tasqx: Tasqx, source: Source, plan: Plan): Promise<{ added: number; updated: number; closed: number }> {
  const counts = { added: 0, updated: 0, closed: 0 };
  const existing = new Map((await tasqx.list("status:any")).flatMap((task) => task.tags.map((tag) => [tag, task] as const)));
  const ids = new Map<string, number>();

  for (const task of plan.tasks) {
    const tag = tagFor(source, task.key);
    const known = existing.get(tag);
    const note = `Source: ${source.id} ${task.key}\n\n${task.body}`.trim();
    if (!known) {
      if (task.closed) continue;
      const { title, checks, priority } = task;
      const created = await tasqx.call<{ short_id: number }>("task.add", {
        title,
        project: tasqx.project,
        checks: [...new Set(checks)],
        tags: [tag],
        ...(priority && { priority }),
      });
      await tasqx.annotate(created.short_id, note);
      ids.set(task.key, created.short_id);
      counts.added++;
      continue;
    }
    ids.set(task.key, known.short_id);
    if (known.status === "done" || known.status === "cancelled") continue;
    if (task.closed) {
      await tasqx.annotate(known.short_id, `Closed at the source (${source.id} ${task.key}).`);
      await tasqx.call("task.cancel", { ref: known.short_id, actor: tasqx.actor });
      counts.closed++;
      continue;
    }
    const detail = await tasqx.get(known.short_id);
    let changed = false;
    if (detail.title !== task.title || (task.priority && detail.priority !== task.priority)) {
      const set = { title: task.title, ...(task.priority && { priority: task.priority }) };
      await tasqx.call("task.modify", { ref: known.short_id, set, actor: tasqx.actor });
      changed = true;
    }
    if (detail.first_annotation && detail.first_annotation.body !== note) {
      await tasqx.call("annotation.update", { ref: known.short_id, annotation_id: detail.first_annotation.id, body: note });
      changed = true;
    }
    for (const body of new Set(task.checks)) {
      if (detail.checks.some((check) => check.body === body)) continue;
      await tasqx.call("check.add", { ref: known.short_id, body });
      changed = true;
    }
    for (const check of detail.checks) {
      if (check.state === "passed" || task.checks.includes(check.body)) continue;
      await tasqx.call("check.remove", { ref: known.short_id, check_id: check.id });
      changed = true;
    }
    if (changed) counts.updated++;
  }

  const dependencies = new Map([...existing.values()].map((task) => [task.short_id, task.depends_on]));
  for (const task of plan.tasks) {
    const ref = ids.get(task.key);
    if (!ref || task.closed) continue;
    for (const key of task.dependsOn) {
      const dependsOn = ids.get(key) ?? existing.get(tagFor(source, key))?.short_id;
      const closedAtSource = plan.tasks.some((other) => other.key === key && other.closed);
      if (!dependsOn && closedAtSource) continue;
      if (!dependsOn) throw new Error(`"${task.title}" depends on "${key}", which is not in the source`);
      if (!dependencies.get(ref)?.includes(dependsOn)) await tasqx.call("dependency.add", { ref, depends_on: dependsOn });
    }
  }
  if (plan.background) await tasqx.remember(plan.background.title, plan.background.body, plan.background.source);
  return counts;
}

export async function syncSource(task: Task, event: SourceEvent, note: string): Promise<void> {
  for (const source of SOURCES) {
    const prefix = `src-${source.id}-`;
    const tag = task.tags.find((candidate) => candidate.startsWith(prefix));
    if (tag) await source.sync?.(tag.slice(prefix.length).toUpperCase(), event, note);
  }
}
