import type { Config } from "./config.ts";
import type { Diff } from "./git.ts";

export type ReviewDepth = "skip" | "light" | "full";

const SENSITIVE =
  /auth|login|password|secret|token|session|permission|crypt|payment|money|migrat|schema|\bsql\b|delete|destroy|drop table|\block\b|mutex|concurren|\beval\b|exec\(/i;

export function reviewDepth(mode: Config["mode"], title: string, diff: Diff): { depth: ReviewDepth; why: string } {
  if (mode === "full") return { depth: "full", why: "mode full" };
  const changed = diff.patch.split("\n").filter((line) => /^[+-]/.test(line)).join("\n");
  const hit = SENSITIVE.exec(`${title}\n${changed}`)?.[0];
  const small = diff.lines <= 20 && changed.length <= 1500 && diff.files.length <= 2;
  if (mode === "fast") return small && !hit ? { depth: "skip", why: "mode fast, small change" } : { depth: "light", why: "mode fast" };
  if (hit) return { depth: "full", why: `touches "${hit}"` };
  if (small) return { depth: "light", why: `small change (${diff.lines} lines)` };
  return { depth: "full", why: `${diff.lines} lines in ${diff.files.length} file(s)` };
}
