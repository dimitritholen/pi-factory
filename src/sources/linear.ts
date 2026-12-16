import { type Source, type SourceEvent, type SourceTask, splitChecks } from "./source.ts";

interface Issue {
  identifier: string;
  title: string;
  description: string | null;
  url: string;
  priority: number;
  state: { type: string };
  inverseRelations: { nodes: { type: string; issue: { identifier: string; state: { type: string } } }[] };
}

const CLOSED = ["completed", "canceled", "duplicate"];
const PRIORITIES: SourceTask["priority"][] = [null, "H", "H", "M", "L"];
const STATE_FOR: Partial<Record<SourceEvent, string>> = { started: "started", done: "completed" };

async function linearApi<T>(query: string, variables: object): Promise<T> {
  const key = process.env.LINEAR_API_KEY;
  if (!key) throw new Error("set LINEAR_API_KEY in the environment to use Linear");
  const response = await fetch("https://api.linear.app/graphql", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: key },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = (await response.json()) as { data: T; errors?: { message: string }[] };
  if (errors) throw new Error(`Linear: ${errors.map((error) => error.message).join("; ")}`);
  return data;
}

export function toSourceTask(issue: Issue): SourceTask {
  const { body, checks } = splitChecks(issue.description ?? "");
  return {
    key: issue.identifier,
    title: issue.title,
    body: `${issue.url}\n\n${body}`.trim(),
    checks,
    dependsOn: issue.inverseRelations.nodes
      .filter((relation) => relation.type === "blocks" && !CLOSED.includes(relation.issue.state.type))
      .map((relation) => relation.issue.identifier),
    priority: PRIORITIES[issue.priority],
    closed: CLOSED.includes(issue.state.type),
  };
}

export const linear: Source = {
  id: "linear",
  match: (text) => /\blinear\b(?:\s+project)?[\s:]+["']?(.+?)["']?\s*$/i.exec(text)?.[1] ?? null,

  async load(project) {
    const issues: Issue[] = [];
    let after: string | null = null;
    do {
      const data: { issues: { nodes: Issue[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } = await linearApi(
        `query($project: String!, $after: String) {
          issues(first: 50, after: $after, filter: { project: { name: { eqIgnoreCase: $project } } }) {
            nodes { identifier title description url priority state { type } inverseRelations { nodes { type issue { identifier state { type } } } } }
            pageInfo { hasNextPage endCursor }
          }
        }`,
        { project, after },
      );
      issues.push(...data.issues.nodes);
      after = data.issues.pageInfo.hasNextPage ? data.issues.pageInfo.endCursor : null;
    } while (after);
    if (issues.length === 0) throw new Error(`no issues found in Linear project "${project}"`);
    return { tasks: issues.map(toSourceTask) };
  },

  async sync(key, event, note) {
    const { issue } = await linearApi<{ issue: { id: string; team: { states: { nodes: { id: string; type: string; position: number }[] } } } }>(
      "query($id: String!) { issue(id: $id) { id team { states { nodes { id type position } } } } }",
      { id: key },
    );
    const state = issue.team.states.nodes
      .filter((candidate) => candidate.type === STATE_FOR[event])
      .sort((a, b) => a.position - b.position)[0];
    if (state) {
      await linearApi("mutation($id: String!, $stateId: String!) { issueUpdate(id: $id, input: { stateId: $stateId }) { success } }", {
        id: issue.id,
        stateId: state.id,
      });
    }
    await linearApi("mutation($issueId: String!, $body: String!) { commentCreate(input: { issueId: $issueId, body: $body }) { success } }", {
      issueId: issue.id,
      body: note,
    });
  },
};
