import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { mergeConfig } from "../src/config.ts";
import { Factory } from "../src/factory.ts";
import { findSource, importPlan } from "../src/sources/index.ts";

const base = realpathSync(mkdtempSync(join(tmpdir(), "pi-factory-")));
const root = join(base, "shop");
const log = join(base, "agents.log");
const messages: string[] = [];
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const task = (title: string, extra = "") => `# ${title}\n${extra}\n## Acceptance criteria\n- it works\n`;

process.env.TASQX_DB = join(base, "tasks.db");
process.env.TASQX_CONFIG_DIR = join(base, "config");
process.env.FAKE_LOG = log;
process.argv[1] = join(import.meta.dirname, "fake-pi.ts");

const factory = new Factory(root, mergeConfig(root, { stop: { escalations: 9 } }), "fake/model", { progress: () => {}, message: (text) => messages.push(text) });

async function importTasks() {
  const { source, target } = findSource("./tasks");
  return importPlan(factory.tasqx, source, await source.load(target, { root, plan: async () => ({ tasks: [] }) }));
}

before(async () => {
  mkdirSync(join(root, "tasks"), { recursive: true });
  writeFileSync(join(root, "tasks/1.md"), task("Plain"));
  writeFileSync(join(root, "tasks/2.md"), `---\ndepends_on: 1\n---\n${task("Flawed")}`);
  writeFileSync(join(root, "tasks/3.md"), task("Hopeless"));
  writeFileSync(join(root, "tasks/4.md"), task("Vague"));
  execFileSync("git", ["init", "-q", "-b", "main", root]);
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  git("add", ".");
  git("commit", "-qm", "start");
  await factory.tasqx.ensureProject();
});
after(() => rmSync(base, { recursive: true }));

test("importing twice updates instead of duplicating", async () => {
  assert.deepEqual(await importTasks(), { added: 4, updated: 0, closed: 0 });
  assert.deepEqual(await importTasks(), { added: 0, updated: 0, closed: 0 });
  writeFileSync(join(root, "tasks/1.md"), task("Plain", "More detail."));
  assert.deepEqual(await importTasks(), { added: 0, updated: 1, closed: 0 });
  assert.deepEqual((await factory.tasqx.get(2)).depends_on, [1]);
});

test("a run ships good work, fixes once, and escalates the rest", async () => {
  await factory.start();

  const shipped = git("log", "--format=%s", "factory/shop", "^main").split("\n");
  assert.deepEqual(shipped.sort(), ["Flawed (#2)", "Plain (#1)"]);
  assert.equal(git("show", "factory/shop:file-2.txt"), "good 2");
  assert.equal(git("rev-parse", "--abbrev-ref", "HEAD"), "main");

  const plain = await factory.tasqx.get(1) as any;
  assert.equal(plain.status, "done");
  assert.deepEqual(plain.git_refs.map((ref: any) => ref.kind).sort(), ["branch", "commit"]);
  assert.deepEqual(plain.tokens.map((row: any) => row.tool).sort(), ["pi-factory:builder", "pi-factory:reviewer"]);
  assert.equal((await factory.tasqx.list("status:triage"))[0].title, "Tidy the docs");
  assert.match(await factory.tasqx.brief(2), /made file 1/);

  const hopeless = await factory.tasqx.get(3) as any;
  assert.ok(hopeless.tags.includes("factory-escalated"));
  assert.equal(hopeless.claimed_by, null);
  assert.doesNotMatch(hopeless.annotations.at(-1).body, /hypothetical/);
  assert.equal(git("show", "task/3-hopeless:file-3.txt"), "bad");
  assert.ok(messages.some((text) => text.includes("#4 Vague needs you") && text.includes("which one?")));
});

test("an answered escalation is picked up again", async () => {
  await factory.retry(4, "the first one");
  await factory.start();
  assert.equal((await factory.tasqx.get(4)).status, "done");
  assert.match(readFileSync(log, "utf8"), /builder resumed/);
});

test("every builder result of the first runs got a reviewer, with one fix round at most", () => {
  const runs = readFileSync(log, "utf8").split("\n");
  assert.equal(runs.filter((role) => role.startsWith("builder")).length, 1 + 2 + 2 + 2);
  assert.equal(runs.filter((role) => role === "reviewer").length, 1 + 2 + 2 + 1);
});

test("parallel tasks that turn out to conflict both land", async () => {
  rmSync(join(root, "tasks"), { recursive: true });
  mkdirSync(join(root, "tasks"));
  writeFileSync(join(root, "tasks/5.md"), task("Shared one", "Touches a.txt."));
  writeFileSync(join(root, "tasks/6.md"), task("Shared two", "Touches b.txt."));
  for (const name of ["a.txt", "b.txt"]) writeFileSync(join(root, name), "x\n");
  git("checkout", "-q", "-b", "next", "factory/shop");
  git("add", "a.txt", "b.txt");
  git("commit", "-qm", "files");
  await importTasks();
  await factory.start();
  assert.equal((await factory.tasqx.get(6)).status, "done");
  assert.equal((await factory.tasqx.get(7)).status, "done");
  assert.ok(messages.some((text) => text.includes("runs again on its own")));
});
