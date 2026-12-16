# Design

## The main choice

The orchestrator is code, not a model. It uses no tokens, cannot drift, and does the same thing on task 40 as on task 1. Models only do what needs judgement: plan, find files, build, review.

## Architecture

| Part | What | Where |
|---|---|---|
| Extension | `/factory` command, `factory` tool, registers the tasqx MCP server | `src/index.ts` |
| Orchestrator | Task loop, gates, escalation, speed modes | `src/factory.ts`, `src/risk.ts` |
| Subagents | Four role files, each run as its own `pi` process | `agents/*.md`, `src/agents.ts`, `src/prompts.ts` |
| Extension inside a subagent | `report` tool, guards, context limit, tasqx tools of that role | `src/child.ts`, `src/guard.ts`, `src/reports.ts` |
| Sources | One interface, three importers | `src/sources/` |
| tasqx and git | Thin wrappers around the two programs | `src/tasqx.ts`, `src/git.ts` |

Hooks: `tool_call` (guards), the end of a turn (context and token limit), `session_shutdown` (stop cleanly). No runtime dependencies.

| Role | Tools | tasqx tools | Sees |
|---|---|---|---|
| planner | read, search | search_memory | The brief and the repository |
| scout | read, search | none | The task |
| builder | read, search, edit, write, bash | set_check, search_memory, add_memory | The task brief from tasqx, the file list, the policy |
| reviewer | read, search | none | The task, checks with evidence, the diff, `AGENTS.md` |

## Where this differs from the request

- **No skills or prompt templates.** The instruction for the main agent fits in the description of the `factory` tool. A skill would say the same thing twice and take up context in every session.
- **The orchestrator claims tasks, not the builder.** A builder that forgets to claim or release would break the loop.
- **The orchestrator talks to tasqx through `tasqx api`.** It is the same interface as the MCP server, but works from code, and it can record git references, which the MCP server cannot. Subagents and your own session use MCP.

## A task from start to finish

Numbers refer to the techniques in [RESEARCH.md](RESEARCH.md).

| Step | Who | What | Technique |
|---|---|---|---|
| 1 | planner | Only for a brief: split it into tasks with checks; you confirm | 11 |
| 2 | code | Import into tasqx; the same source twice adds nothing | |
| 3 | code | Take the next workable task, claim it, make a worktree | 3, 8 |
| 4 | scout | List the files. Skipped when the task names them or the repository is small | 9 |
| 5 | builder | Smallest change, narrow test, mark checks with evidence | 1, 2, 7 |
| 6 | code | Every check passed with evidence? Does `commands.check` pass? Otherwise back once | 6 |
| 7 | code | Choose the review depth from size and risk | 10 |
| 8 | reviewer | Judge the diff | 4 |
| 9 | builder | Solve blocking findings, or reject them with evidence; then one last look | 5 |
| 10 | code | Commit, rebase onto `factory/<project>`, record commit and tokens, complete, update the source | |
| 11 | code | When the backlog is empty: `commands.final` on the result | 7 |

## Guardrails

**When it stops and asks.** The builder reports a question, blocking findings remain, the gate fails twice, the token budget of the task is spent, the task doesn't fit in 4 contexts, or it conflicts twice. The task is released and tagged `factory-escalated`, its work is kept on a branch, and the reason is stored in tasqx. Your answer with `/factory retry` goes to the builder and the reviewer. After 3 such tasks the factory stops.

**What blocks.** The reviewer calls a finding blocking, quotes what it violates, and states separately when it occurs: in normal use, on unusual input, or as an attack. Code decides: without a quote, or on unusual input, it becomes a note in tasqx. The second look may only bring up earlier findings or what the fix broke.

**Scope.** The builder puts other ideas in its report. They become proposals in tasqx (`tasqx triage`), never work.

**Context.** Each builder starts fresh with the tasqx brief. Above `contextTokens` it reports what is done, what is left and what it learned. The next one continues in the same worktree.

**Parallel.** Two tasks run together only when the files of both are known and different. If they still conflict, the later one runs again on its own.

**Safety.** Subagents can't push, commit, publish, deploy or delete outside the worktree. This is a list of patterns that catches accidents, not a sandbox. The configuration is only read in a trusted project. The Linear key is removed from the environment of subagents.

## Tests

| `tests` | Bug fix | New behaviour | Rename, config, copy |
|---|---|---|---|
| `risk` (default) | One test that fails without the fix | Main path, plus the one edge case that would really hurt | None |
| `always` | Same as new behaviour | Main path and the most important edge case | None, unless behaviour changes |
| `never` | None | None | None |

In the loop only the narrowest test runs. The full suite runs once, at the end.

## Speed modes

| | `fast` | `auto` (default) | `full` |
|---|---|---|---|
| Scout | Never | More than 40 files and none named | Unless files are named |
| Small change | No review | Light review | Full review |
| Larger or sensitive change | Light review | Full review | Full review |

A light review is the same review by a cheaper model. Without a second model, the builder's model reviews in a fresh context, and the output says so.

## Settings

All in `.pi/factory.json`; an unknown name is an error.

| Setting | Default |
|---|---|
| `project` | folder name |
| `source` | none |
| `models.planner`, `models.scout`, `models.builder` | session model |
| `models.reviewer` | builder |
| `models.lightReviewer` | scout, else reviewer |
| `mode` | `auto` |
| `tests` | `risk` |
| `commands.setup`, `commands.check`, `commands.final` | none |
| `link` | `["node_modules", ".venv"]` |
| `contextTokens` | `120000` |
| `reviewRounds` | `1` |
| `parallel` | `2` |
| `timeoutMinutes` | `30` |
| `stop.escalations`, `stop.tasks`, `stop.tokens` | `3`, none, none |
| `push` | `false` |
| `extensions` | `[]` |

Fixed on purpose: at most 4 contexts per task, one repair after a failed gate, and the size of a small change. Nobody has needed to change them yet.
