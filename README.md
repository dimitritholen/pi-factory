> **Archived.** Built in December 2026 as a software factory for the Pi coding agent: a fresh builder per task, review by another model, one commit per task. My own benchmark showed it took 1.2 to 3.6 times as long as plain Pi, which solved nearly everything too. The benchmark and research notes are the most useful part. No longer developed.

# pi-factory

A software factory for the [Pi](https://pi.dev) coding agent. Point it at markdown tasks, a brief or a Linear project. It works through them one by one: a builder with a fresh context per task, a review by another model, one commit per task.

- Your branch is never touched. Work lands on `factory/<project>`.
- [tasqx](https://github.com/dimitritholen/tasqx) is the only record: tasks, checks with evidence, decisions, tokens and commits. Stop whenever you like and continue later.
- It stops and asks when a task is ambiguous, a review keeps failing or a step is destructive.

It costs more than a plain Pi session: 1.2 to 3.6 times the time and up to 2.7 times the model cost on our [benchmark](BENCHMARK.md), where plain Pi also solved nearly everything. Use it for a backlog you don't want to sit next to, not for one small change.

## Install

```sh
pi install git:github.com/dimitritholen/pi-factory
```

You need:

- Pi (tested on 1.8.0 and 1.10.0), git, and a git repository with at least one commit.
- tasqx (tested on 0.16.0): `brew install dimitritholen/tasqx/tasqx`, or see its [quick start](https://github.com/dimitritholen/tasqx#quick-start).
- A model you are signed in to in Pi. A second one from another family is recommended for the reviews.
- For Linear: `LINEAR_API_KEY` in your environment.

Keys come only from the environment or Pi's own sign-in. Never put one in `.pi/factory.json`.

## Quick start

**Markdown.** A folder with a file per task, or one file with a checklist:

```
/factory start ./tasks
/factory start ./TODO.md
```

```md
# Export invoices as CSV

Add a command `export` for the bookkeeper.

## Acceptance criteria
- it prints a header and one line per invoice
- `--from` and `--to` both include their own day
```

Optional frontmatter: `priority: high`, `depends_on: 1-vat.md`, `status: done`. In a checklist, every top-level `- [ ]` is a task, an indented `- [ ]` is a check, and `(after: other task)` is a dependency. Starting again on the same source updates what changed and adds nothing twice.

**A brief.** The planner splits it into tasks and shows you the plan before anything starts:

```
/factory start brief docs/brief.md
```

**Linear.** Checklists and "Acceptance criteria" in an issue become checks; "blocked by" becomes a dependency:

```
/factory start linear project Billing
```

The issue gets a status and a comment when its task starts and completes, and a comment when it needs you.

You can also ask in your own words ("work through the tasks in ./tasks"). Without a UI, add `--yes`:

```sh
pi --approve -p "/factory start ./tasks --yes" </dev/null
```

## Commands

| Command | What it does |
|---|---|
| `/factory start <source> [--fast\|--full] [--yes]` | Import and start |
| `/factory status` | Progress, running tasks, tokens |
| `/factory pause` · `resume` | Finish running tasks and start no new ones · continue |
| `/factory stop` | Stop now; unfinished tasks go back to the backlog |
| `/factory skip <id>` | Leave a task out |
| `/factory retry <id> [answer]` | Continue a task that needed you, with your answer |
| `/factory final` | Run the full test gate on the result |

When a task needs you, its work so far is on the branch `task/<id>-<title>`. When you are happy with the result, merge `factory/<project>` yourself.

## Configuration

Everything is in `.pi/factory.json`, and everything is optional. It runs commands, so Pi has to trust the project (`/trust`). A good start:

```json
{
  "models": { "reviewer": "openai/gpt-6.2-sol", "scout": "openai/gpt-6-luna" },
  "commands": { "check": "npm run typecheck", "final": "npm test" }
}
```

| Setting | Default | Meaning |
|---|---|---|
| `project` | folder name | Project name in tasqx and in the branch |
| `source` | none | Source for `/factory start` without an argument |
| `models.builder`, `models.planner`, `models.scout` | your session model | `provider/model`, optionally with `:thinking` |
| `models.reviewer` | the builder | Reviewer for full reviews |
| `models.lightReviewer` | the scout, else the reviewer | Reviewer for light reviews |
| `mode` | `auto` | `auto`, `fast` or `full` |
| `tests` | `risk` | `risk`, `always` or `never` |
| `commands.setup` | none | Runs in every new worktree |
| `commands.check` | none | Quick check after every build, such as a type check |
| `commands.final` | none | Full suite, once, when the backlog is empty |
| `link` | `node_modules`, `.venv` | Folders linked into every worktree |
| `contextTokens` | `120000` | Above this, a builder hands over to a fresh one |
| `reviewRounds` | `1` | Fix rounds before a task needs you |
| `parallel` | `2` | Tasks at the same time, only when they touch different files |
| `timeoutMinutes` | `30` | Limit per agent |
| `stop.escalations` | `3` | Stop after this many tasks that need you |
| `stop.tasks`, `stop.tokens` | none | Stop after this many tasks or fresh tokens |
| `push` | `false` | Push `factory/<project>` after every task |
| `extensions` | none | Pi extensions for the subagents, such as a provider |

Subagents start without your other extensions. If your model comes from an extension, list it in `extensions`.

## Speed modes

| | Scout | Review |
|---|---|---|
| `fast` | never | none for a small, harmless change; otherwise light |
| `auto` | when the repository has more than 40 files and the task names none | light for a small change, full for the rest |
| `full` | unless the task names its files | always full |

Small is at most 20 changed lines in 2 files. A change that touches things like access, secrets, payments, migrations or deletion is never small.

## Limits

- The guard that blocks `git push`, publishing and deleting outside the worktree catches accidents. It is not a sandbox: run the factory in a container if you don't trust the tasks.
- Text in an issue or brief goes to an agent that can run commands. Only use sources whose authors you trust.
- Without a UI, a task that needs you doesn't change the exit code. Read the output.

## Add a source

A source is one file in `src/sources/` that implements `Source`:

```ts
export const jira: Source = {
  id: "jira",
  match: (text) => /\bjira\s+(\S+)/i.exec(text)?.[1] ?? null,
  load: async (target, ctx) => ({ tasks: [/* SourceTask */] }),
  sync: async (key, event, note) => {},
};
```

- `match` returns the target when the text is about your source. `load` returns the tasks, each with a stable `key`. `sync` is optional and reports `started`, `done` and `escalated` back.
- Add it to `SOURCES` in `src/sources/index.ts`. Importing twice, dependencies and tasks closed at the source work without further code.

## Uninstall

```sh
pi remove git:github.com/dimitritholen/pi-factory
```

This leaves `.pi/factory.json`, the `factory/<project>` branch and your tasqx data, which you can delete yourself.

## Development

`npm test` runs the tests (needs tasqx and a Node version that runs TypeScript, tested on 26; no model calls). See [DESIGN.md](DESIGN.md), [RESEARCH.md](RESEARCH.md) and [CREDITS.md](CREDITS.md).

MIT
