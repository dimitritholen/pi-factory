export interface SourceTask {
  key: string;
  title: string;
  body: string;
  checks: string[];
  dependsOn: string[];
  priority: "H" | "M" | "L" | null;
  closed: boolean;
}

export interface Plan {
  tasks: SourceTask[];
  background?: { title: string; body: string; source: string };
}

export interface SourceContext {
  root: string;
  plan(brief: string, path: string): Promise<Plan>;
}

export type SourceEvent = "started" | "done" | "escalated";

export interface Source {
  id: string;
  match(text: string): string | null;
  load(target: string, ctx: SourceContext): Promise<Plan>;
  sync?(key: string, event: SourceEvent, note: string): Promise<void>;
}

const ITEM = /^(\s*)[-*]\s+(?:\[([ xX])\]\s+)?(.*)$/;

export function splitChecks(markdown: string): { body: string; checks: string[] } {
  const body: string[] = [];
  const checks: string[] = [];
  let inCriteria = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^#+\s/.test(line)) {
      inCriteria = /acceptance|criteria|definition of done|checks/i.test(line);
      if (inCriteria) continue;
    }
    const item = ITEM.exec(line);
    if (item && (inCriteria || item[2] !== undefined)) checks.push(item[3].trim());
    else if (!inCriteria || line.trim()) body.push(line);
  }
  return { body: body.join("\n").trim(), checks };
}
