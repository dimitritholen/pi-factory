import { relative, resolve } from "node:path";

const BLOCKED: [RegExp, string][] = [
  [/\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*(push|commit|merge|rebase|reset|clean|stash|worktree|checkout(?!\s+--\s)|switch|update-ref)\b/, "the factory owns git; leave your changes uncommitted"],
  [/\bgit\s+branch\s+-[dDmMf]/, "the factory owns git branches"],
  [/\brm\s+(?:-\S+\s+)*(?:["']?(?:\/|~|\$HOME|\.\.))/, "deletes outside the worktree"],
  [/\b(?:npm|pnpm|yarn|bun|cargo|twine|gem)\s+publish\b|\bgh\s+(?:pr|release|repo|issue)\s+(?:create|merge|delete|edit|close)/, "publishes something"],
  [/\bsudo\b|\b(?:terraform|tofu)\s+(?:apply|destroy)\b|\bkubectl\s+(?:apply|delete|scale)\b/, "changes shared infrastructure or the system"],
  [/\b(?:drop\s+(?:table|database|schema)|truncate\s+table)\b/i, "destroys data"],
  [/\b(?:curl|wget)\b[^|;]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/, "runs a downloaded script"],
];

export function blockedCommand(command: string): string | null {
  return BLOCKED.find(([pattern]) => pattern.test(command))?.[1] ?? null;
}

export function outside(cwd: string, path: string): boolean {
  return /^\.\.(?:[/\\]|$)/.test(relative(cwd, resolve(cwd, path)));
}
