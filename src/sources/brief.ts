import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { markdown } from "./markdown.ts";
import type { Source } from "./source.ts";

export const brief: Source = {
  id: "brief",
  match: (text) => (/\b(brief|spec|specification|prd)\b/i.test(text) ? markdown.match(text) : null),
  load: (target, { root, plan }) => plan(readFileSync(resolve(root, target), "utf8"), target),
};
