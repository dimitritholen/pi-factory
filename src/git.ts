import { existsSync, symlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { exec } from "./exec.ts";

export interface Diff {
  patch: string;
  files: string[];
  lines: number;
}

export class ConflictError extends Error {}

export class Repo {
  readonly root: string;
  readonly branch: string;
  private readonly link: string[];
  private queue: Promise<unknown> = Promise.resolve();

  constructor(root: string, project: string, link: string[]) {
    this.root = root;
    this.branch = `factory/${project}`;
    this.link = link;
  }

  static async root(cwd: string): Promise<string> {
    const { code, stdout } = await exec("git", ["rev-parse", "--show-toplevel"], { cwd });
    if (code !== 0) throw new Error("pi-factory needs a git repository with at least one commit");
    return stdout.trim();
  }

  private async git(args: string[], cwd = this.root): Promise<string> {
    const { code, stdout, stderr } = await exec("git", args, { cwd });
    if (code !== 0) throw new Error(`git ${args[0]}: ${(stderr || stdout).trim()}`);
    return stdout.trim();
  }

  private async ok(args: string[], cwd = this.root): Promise<boolean> {
    return (await exec("git", args, { cwd })).code === 0;
  }

  async prepareBranch(): Promise<void> {
    await this.git(["worktree", "prune"]);
    const worktrees = await this.git(["worktree", "list", "--porcelain"]);
    if (worktrees.split("\n").includes(`branch refs/heads/${this.branch}`)) {
      throw new Error(`${this.branch} is checked out; switch to another branch so the factory can move it`);
    }
    if (!(await this.ok(["rev-parse", "--verify", "--quiet", `refs/heads/${this.branch}`]))) {
      await this.git(["branch", this.branch, "HEAD"]);
    } else if (await this.ok(["merge-base", "--is-ancestor", this.branch, "HEAD"])) {
      await this.git(["fetch", "--quiet", ".", `HEAD:${this.branch}`]);
    }
  }

  async addWorktree(name: string): Promise<string> {
    const path = join(dirname(this.root), `${basename(this.root)}.factory`, name);
    await this.removeWorktree(path);
    await this.git(["worktree", "add", "--quiet", "--detach", path, this.branch]);
    for (const dir of this.link) {
      const source = join(this.root, dir);
      if (existsSync(source) && !existsSync(join(path, dir))) symlinkSync(source, join(path, dir));
    }
    return path;
  }

  async startBranch(cwd: string, branch: string): Promise<{ resumed: boolean }> {
    const parked = await this.ok(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
    const resumed = parked && (await this.ok(["cherry-pick", "--no-commit", branch], cwd));
    if (parked && !resumed) await this.git(["reset", "--quiet", "--hard"], cwd);
    await this.git(["checkout", "--quiet", "-B", branch], cwd);
    return { resumed };
  }

  async removeWorktree(path: string): Promise<void> {
    if (existsSync(path)) await this.git(["worktree", "remove", "--force", path]);
  }

  async deleteBranch(branch: string): Promise<void> {
    await this.git(["branch", "--quiet", "-D", branch]);
  }

  private async stage(cwd: string): Promise<void> {
    await this.git(["add", "-A", "--", ".", ...this.link.map((dir) => `:(exclude)${dir}`)], cwd);
  }

  async diff(cwd: string): Promise<Diff> {
    await this.stage(cwd);
    const patch = await this.git(["diff", "--cached", "HEAD"], cwd);
    const numstat = await this.git(["diff", "--cached", "--numstat", "--no-renames", "HEAD"], cwd);
    const rows = numstat.split("\n").filter(Boolean).map((row) => row.split("\t"));
    const lines = rows.reduce((sum, [added, removed]) => sum + (Number(added) || 0) + (Number(removed) || 0), 0);
    return { patch, files: rows.map((row) => row[2]), lines };
  }

  async commit(cwd: string, message: string): Promise<void> {
    await this.stage(cwd);
    await this.git(["commit", "--quiet", "-m", message], cwd);
  }

  async park(cwd: string, message: string): Promise<void> {
    await this.stage(cwd);
    if (!(await this.ok(["diff", "--cached", "--quiet", "HEAD"], cwd))) {
      await this.git(["commit", "--quiet", "--no-verify", "-m", message], cwd);
    }
  }

  integrate(cwd: string, branch: string): Promise<string> {
    const run = async () => {
      if (!(await this.ok(["rebase", "--quiet", this.branch], cwd))) {
        await this.git(["rebase", "--abort"], cwd);
        throw new ConflictError(`${branch} conflicts with work that landed on ${this.branch} in the meantime`);
      }
      await this.git(["fetch", "--quiet", ".", `${branch}:${this.branch}`]);
      return this.git(["rev-parse", this.branch]);
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => {});
    return result;
  }

  async push(): Promise<void> {
    await this.git(["push", "--quiet", "origin", this.branch]);
  }

  async commitUrl(sha: string): Promise<string | null> {
    const { code, stdout } = await exec("git", ["remote", "get-url", "origin"], { cwd: this.root });
    const match = code === 0 && /^(?:https:\/\/|git@)([^/:]+)[/:](.+?)(?:\.git)?$/.exec(stdout.trim());
    return match ? `https://${match[1]}/${match[2]}/commit/${sha}` : null;
  }

  async trackedFiles(): Promise<string[]> {
    return (await this.git(["ls-files"])).split("\n").filter(Boolean);
  }
}
