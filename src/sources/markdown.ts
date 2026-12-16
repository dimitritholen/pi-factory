import { globSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize, relative } from "node:path";
import { frontmatter, list, slug } from "../text.ts";
import { type Source, type SourceTask, splitChecks } from "./source.ts";

const DEPENDS = /\s*\((?:depends on|after):?\s*([^)]+)\)\s*$/i;

function priority(value: string | undefined): SourceTask["priority"] {
  const letter = value?.[0]?.toUpperCase();
  return letter === "H" || letter === "M" || letter === "L" ? letter : null;
}

export function parseTaskFile(path: string, text: string): SourceTask {
  const { data, body } = frontmatter(text);
  const heading = /^#\s+(.+)$/m.exec(body);
  const rest = splitChecks(heading ? body.replace(heading[0], "") : body);
  return {
    key: path,
    title: data.title ?? heading?.[1].trim() ?? basename(path, ".md"),
    ...rest,
    dependsOn: list(data.depends_on ?? data.depends).map((ref) => normalize(join(dirname(path), ref.endsWith(".md") ? ref : `${ref}.md`))),
    priority: priority(data.priority),
    closed: /^(done|closed|cancelled)$/i.test(data.status ?? ""),
  };
}

export function parseChecklist(path: string, text: string): SourceTask[] {
  const tasks: SourceTask[] = [];
  const keyOf = (title: string) => `${path}#${slug(title)}`;
  for (const line of text.split(/\r?\n/)) {
    const top = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line);
    if (top) {
      const depends = DEPENDS.exec(top[2]);
      const title = top[2].replace(DEPENDS, "").trim();
      const dependsOn = list(depends?.[1]).map(keyOf);
      tasks.push({ key: keyOf(title), title, body: "", checks: [], dependsOn, priority: null, closed: top[1] !== " " });
      continue;
    }
    const current = tasks.at(-1);
    if (!current || !/^\s+\S/.test(line)) continue;
    const nested = /^\s+[-*]\s+\[[ xX]\]\s+(.+)$/.exec(line);
    if (nested) current.checks.push(nested[1].trim());
    else current.body = `${current.body}\n${line.trim()}`.trim();
  }
  return tasks;
}

export const markdown: Source = {
  id: "md",
  match: (text) => /(?:^|[\s"'`])((?:[^\s"'`]*\.md)|(?:[^\s"'`]*\/[^\s"'`]*))/.exec(text)?.[1] ?? null,
  async load(target, { root }) {
    const path = isAbsolute(target) ? relative(root, target) : normalize(target);
    const isDirectory = statSync(join(root, path), { throwIfNoEntry: false })?.isDirectory();
    const files = globSync(isDirectory ? join(path, "*.md") : path, { cwd: root }).sort();
    if (files.length === 0) throw new Error(`no markdown files match ${target}`);
    const read = (file: string) => readFileSync(join(root, file), "utf8");
    const checklist = files.length === 1 && !/^#+\s.*(acceptance|criteria|definition of done|checks)/im.test(read(files[0]));
    const items = checklist ? parseChecklist(files[0], read(files[0])) : [];
    return { tasks: items.length > 0 ? items : files.map((file) => parseTaskFile(file, read(file))) };
  },
};
