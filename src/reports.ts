import { type Static, Type } from "typebox";

const text = (description: string) => Type.String({ description });

const planner = Type.Object({
  questions: Type.Array(text("A question whose answer changes the plan. Empty when the brief is clear enough.")),
  background: text("Decisions, constraints and conventions from the brief that several tasks need. Empty string when there are none."),
  tasks: Type.Array(
    Type.Object({
      key: text("Short unique kebab-case name"),
      title: text("Imperative, specific"),
      description: text("What to change and why, with file or symbol names where known"),
      checks: Type.Array(text("One observable acceptance criterion")),
      dependsOn: Type.Array(text("Key of a task that must be finished first")),
      priority: Type.Union([Type.Literal("H"), Type.Literal("M"), Type.Literal("L")]),
    }),
  ),
});

const scout = Type.Object({
  files: Type.Array(Type.Object({ path: text("Path relative to the repository root"), why: text("At most one sentence, with the relevant symbol or lines") })),
  notes: text("Conventions or an existing helper the builder must know about. Empty string when there are none."),
});

const builder = Type.Object({
  status: Type.Union([Type.Literal("done"), Type.Literal("blocked"), Type.Literal("handoff")]),
  summary: text("The commit message body: what changed and why, naming files and symbols. Not the checks, the test run or the state of the worktree. For a handoff: what is done and what is left."),
  question: Type.Optional(text("For blocked: the one decision or fact you need from the user")),
  extras: Type.Array(text("A real problem or missing piece you found outside this task and left alone. Usually empty.")),
  rejected: Type.Array(text("A review finding you did not act on, with the evidence that it is wrong")),
});

const reviewer = Type.Object({
  findings: Type.Array(
    Type.Object({
      severity: Type.Union([Type.Literal("blocking"), Type.Literal("should-fix"), Type.Literal("nit")]),
      location: text("file:line"),
      problem: text("What is wrong"),
      evidence: text("The input or state and the wrong result it gives"),
      occurs: Type.Union([Type.Literal("normal use"), Type.Literal("unusual input"), Type.Literal("attack")], {
        description:
          "When it goes wrong. normal use: the tool used as the task and the repository describe, with data it really holds. unusual input: malformed, missing or extreme data, or data that only a test fixture has. attack: someone gets access or data they have no right to.",
      }),
      violates: text("For blocking: the check, task sentence or written convention it breaks, quoted, or the existing behaviour that worked before this change. Empty when there is none, and then it is not blocking."),
    }),
  ),
});

export const REPORTS = { planner, scout, builder, reviewer };
export type Role = keyof typeof REPORTS;
export type Report<R extends Role> = Static<(typeof REPORTS)[R]>;
