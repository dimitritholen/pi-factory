import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

export const DEFAULTS = {
  project: null as string | null,
  source: null as string | null,
  models: {
    planner: null as string | null,
    scout: null as string | null,
    builder: null as string | null,
    reviewer: null as string | null,
    lightReviewer: null as string | null,
  },
  mode: "auto" as "auto" | "fast" | "full",
  tests: "risk" as "risk" | "always" | "never",
  commands: { setup: null as string | null, check: null as string | null, final: null as string | null },
  link: ["node_modules", ".venv"],
  contextTokens: 120_000,
  reviewRounds: 1,
  parallel: 2,
  timeoutMinutes: 30,
  stop: { escalations: 3, tasks: null as number | null, tokens: null as number | null },
  push: false,
  extensions: [] as string[],
};

export type Config = Omit<typeof DEFAULTS, "project"> & { project: string };

export const CONFIG_PATH = join(".pi", "factory.json");

export function mergeConfig(root: string, user: Record<string, unknown>): Config {
  const merged: Record<string, unknown> = { ...DEFAULTS };
  for (const [key, value] of Object.entries(user)) {
    if (!(key in DEFAULTS)) throw new Error(`${CONFIG_PATH}: unknown setting "${key}"`);
    const base = merged[key];
    if (base === null || typeof base !== "object" || Array.isArray(base)) {
      merged[key] = value;
      continue;
    }
    for (const nested of Object.keys(value as object)) {
      if (!(nested in base)) throw new Error(`${CONFIG_PATH}: unknown setting "${key}.${nested}"`);
    }
    merged[key] = { ...base, ...(value as object) };
  }
  return { ...(merged as typeof DEFAULTS), project: (merged.project as string | null) ?? basename(root) };
}

export function loadConfig(root: string, trusted: boolean): Config {
  const path = join(root, CONFIG_PATH);
  if (!existsSync(path)) return mergeConfig(root, {});
  if (!trusted) throw new Error(`${CONFIG_PATH} runs commands, so it is only read in a trusted project: run /trust, or start pi with --approve`);
  return mergeConfig(root, JSON.parse(readFileSync(path, "utf8")));
}
