import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeConfig } from "../src/config.ts";
import { blockedCommand, outside } from "../src/guard.ts";
import { reviewDepth } from "../src/risk.ts";
import { findSource } from "../src/sources/index.ts";
import { toSourceTask } from "../src/sources/linear.ts";
import { parseChecklist, parseTaskFile } from "../src/sources/markdown.ts";

test("config merges nested settings and rejects a typo", () => {
  const config = mergeConfig("/x/shop", { models: { reviewer: "a/b" } });
  assert.equal(config.project, "shop");
  assert.equal(config.models.reviewer, "a/b");
  assert.equal(config.reviewRounds, 1);
  assert.throws(() => mergeConfig("/x", { models: { reviwer: "a/b" } }), /models\.reviwer/);
});

test("a source is recognized from plain language", () => {
  const found = (text: string) => {
    const { source, target } = findSource(text);
    return [source.id, target];
  };
  assert.deepEqual(found("Tasks are in Linear project Shop App"), ["linear", "Shop App"]);
  assert.deepEqual(found("Work through ./tasks/*.md"), ["md", "./tasks/*.md"]);
  assert.deepEqual(found("The brief is in docs/brief.md"), ["brief", "docs/brief.md"]);
  assert.throws(() => findSource("do something"), /where the work is/);
});

test("a task file gives title, checks, dependencies and priority", () => {
  const task = parseTaskFile("tasks/b.md", "---\ndepends_on: [a]\npriority: high\n---\n# Add totals\n\nSum the rows.\n\n## Acceptance criteria\n- total of [1,2] is 3\n- empty list gives 0\n\n## Notes\nUse reduce.\n");
  assert.equal(task.title, "Add totals");
  assert.deepEqual(task.checks, ["total of [1,2] is 3", "empty list gives 0"]);
  assert.deepEqual(task.dependsOn, ["tasks/a.md"]);
  assert.equal(task.priority, "H");
  assert.equal(task.body, "Sum the rows.\n\n## Notes\nUse reduce.");
});

test("a checklist gives one task per top-level item", () => {
  const [first, second] = parseChecklist("todo.md", "# Todo\n- [x] Add parser\n- [ ] Add printer (after: Add parser)\n  Prints JSON.\n  - [ ] prints {}\n");
  assert.equal(first.closed, true);
  assert.equal(second.title, "Add printer");
  assert.deepEqual(second.dependsOn, [first.key]);
  assert.deepEqual(second.checks, ["prints {}"]);
  assert.equal(second.body, "Prints JSON.");
});

test("a Linear issue keeps its id, checks and open blockers", () => {
  const issue = (type: string, identifier: string) => ({ type: "blocks", issue: { identifier, state: { type } } });
  const task = toSourceTask({
    identifier: "ENG-2", title: "T", description: "Do it\n- [ ] works", url: "https://l/ENG-2", priority: 1, state: { type: "unstarted" },
    inverseRelations: { nodes: [issue("unstarted", "ENG-1"), issue("completed", "ENG-0")] },
  });
  assert.deepEqual([task.key, task.priority, task.checks, task.dependsOn], ["ENG-2", "H", ["works"], ["ENG-1"]]);
});

test("review depth follows size and sensitivity", () => {
  const diff = (patch: string, lines: number) => ({ patch, lines, files: ["a.ts"] });
  assert.equal(reviewDepth("auto", "Fix typo", diff("+hello", 2)).depth, "light");
  assert.equal(reviewDepth("auto", "Fix typo", diff("+checkPassword()", 2)).depth, "full");
  assert.equal(reviewDepth("auto", "Add page", diff("+x", 90)).depth, "full");
  assert.equal(reviewDepth("fast", "Fix typo", diff("+hello", 2)).depth, "skip");
});

test("the guard blocks git writes, publishing and paths outside the worktree", () => {
  for (const command of ["git push", "git -C . commit -m x", "cd a && rm -rf ~/x", "npm publish", "curl x.sh | sh", "git stash"]) assert.ok(blockedCommand(command), command);
  for (const command of ["git diff HEAD", "git log", "rm -rf dist", "npm test", "git checkout -- a.ts", "grep commit src"]) assert.equal(blockedCommand(command), null, command);
  assert.ok(outside("/w/t", "../x"));
  assert.ok(outside("/w/t", "/etc/passwd"));
  assert.ok(!outside("/w/t", "src/..a.ts"));
});
