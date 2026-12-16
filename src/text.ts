export function slug(text: string, max = 60): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(-max).replace(/^-/, "");
}

export function frontmatter(text: string): { data: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { data: {}, body: text };
  const data: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const pair = /^([\w-]+):\s*(.*?)\s*$/.exec(line);
    if (pair) data[pair[1]] = pair[2];
  }
  return { data, body: text.slice(match[0].length) };
}

export function list(value: string | undefined): string[] {
  return (value ?? "").replace(/^\[|\]$/g, "").split(",").map((item) => item.trim()).filter(Boolean);
}
