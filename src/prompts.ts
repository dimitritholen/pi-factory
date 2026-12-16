import type { Config } from "./config.ts";
import type { Diff } from "./git.ts";
import type { Report } from "./reports.ts";
import type { TaskDetail } from "./tasqx.ts";

const TESTS: Record<Config["tests"], string> = {
  risk: "Tests: size them to the risk. A bug fix gets one test that fails without the fix. New behaviour gets a test for its main path, plus the one edge case that would really hurt (money, access, data loss). Extend an existing test file when there is one. Renames, config, copy and mechanical refactors get no new tests. Every test asserts a result.",
  always: "Tests: every change in behaviour gets a test for its main path and its most important edge case, in the existing test file when there is one. Every test asserts a result.",
  never: "Tests: do not write or change tests, unless the task asks for it.",
};

const MAX_PATCH = 120_000;

const bullets = (items: string[]) => items.map((item) => `- ${item}`).join("\n");

function section(title: string, body: string): string {
  return body.trim() ? `\n\n# ${title}\n\n${body.trim()}` : "";
}

export function scoutPrompt(brief: string): string {
  return `Find the files for this task.${section("Task", brief)}`;
}

export function plannerPrompt(brief: string, path: string): string {
  return `Break this brief down into tasks.${section(`Brief (${path})`, brief)}`;
}

export function builderPrompt(input: {
  task: TaskDetail;
  brief: string;
  config: Config;
  scouted: Report<"scout"> | null;
  resume: boolean;
  problems: string[];
}): string {
  const { task, brief, config, scouted, resume, problems } = input;
  const files = scouted?.files.map((file) => `- ${file.path}: ${file.why}`).join("\n") ?? "";
  let start = `Carry out task #${task.short_id}. Its checks are numbered in the brief; that number is the \`position\` for set_check, with \`ref\` ${task.short_id}.`;
  if (resume) start += "\n\nThis task is in progress: its worktree holds uncommitted work (`git diff HEAD`). Keep what is good and continue from the last notes in the brief; a decision from the user settles the point.";
  if (task.checks.length === 0) start += "\n\nThe task has no checks. State in your summary what you ran to prove it works.";
  return (
    start +
    section("Task brief", brief) +
    section("Files to start from", `${files}\n\n${scouted?.notes ?? ""}`) +
    section("Policy", TESTS[config.tests] + (config.commands.check ? `\n\nThe factory runs \`${config.commands.check}\` after you; it must pass.` : "")) +
    section(
      "Problems to solve",
      problems.length > 0
        ? `The work is in the worktree already. Solve only these problems. Verify each one first: if a review finding is wrong, leave the code as it is and put the finding with your evidence in \`rejected\`.\n\n${bullets(problems)}`
        : "",
    )
  );
}

const DECISION = "Decision from the user: ";
export const decision = (text: string) => DECISION + text;
const decisions = (task: TaskDetail) => task.annotations.filter((note) => note.body.startsWith(DECISION)).map((note) => note.body.slice(DECISION.length));

export function reviewerPrompt(task: TaskDetail, diff: Diff, earlier: string[], rejected: string[]): string {
  const checks = task.checks.map((check) => `- [${check.state}] ${check.body}\n  evidence: ${check.evidence ?? "none"}`).join("\n");
  const patch =
    diff.patch.length > MAX_PATCH
      ? `${diff.patch.slice(0, MAX_PATCH)}\n\n[The diff is cut here. Read the remaining files yourself: ${diff.files.join(", ")}]`
      : diff.patch;
  return (
    `Review this change for task #${task.short_id}: ${task.title}` +
    section("Task", task.first_annotation?.body ?? "") +
    section("Decisions of the user; these settle the point", bullets(decisions(task))) +
    section("Acceptance checks, as marked by the builder", checks) +
    section(
      "Second and last look",
      earlier.length > 0
        ? `You blocked this change before. The builder has answered. Blocking now is only: an earlier finding that is still true, or something the fix itself broke.\n\nEarlier findings:\n${bullets(earlier)}\n\nRejected by the builder, with evidence:\n${bullets(rejected) || "none"}`
        : "",
    ) +
    section("Diff", patch)
  );
}
