# Research

Collected on 2026-12-16 by five research agents (official guidance, Pi packages, papers and spec frameworks, practitioners, known failures), then merged here by technique.

- **Checked** means the claim was read again at the source while making this list. The rest comes from the research agents' reading.
- Star and download counts show use, not effect. No technique was kept on those alone.
- Reddit blocked access; only search snippets were seen, so nothing here rests on it.
- Criteria: 1 code quality, 2 lean code, 3 no context drift, 4 no scope creep, 5 proportional testing, 6 speed.

## What made it

| # | Technique | Criteria | Evidence | Speed cost | Why it made the cut |
|---|---|---|---|---|---|
| 1 | Short minimal-change instruction | 2, 4, 5 | Medium, checked. [2612.04613](https://arxiv.org/abs/2612.04613): 40% less over-engineering on average over 14 models, no significant change in solved tasks; 14% when test files are left out | None | Measured gain for a few lines of prompt |
| 2 | Say explicitly what is authorized | 4 | Medium, checked. [2605.18583](https://arxiv.org/abs/2605.18583): Claude Code acted out of scope in 0.0% of runs with such a text and 17.1% without | None | Same: measured and free |
| 3 | One task per fresh context, state stored outside it | 3, 4 | Medium. [Context rot](https://www.trychroma.com/research/context-rot): 18 models get worse as input grows. Practice: [Ralph](https://ghuntley.com/ralph/), [Anthropic](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | Low | The measured cause and the practical fix agree |
| 4 | Review by another model family, once, in a fresh context | 1 | Medium, checked, mixed. [2610.01471](https://arxiv.org/abs/2610.01471): one same-model plus one cross-model review found 56.7% of planted errors, two same-model reviews 42.7%. [2607.21656](https://arxiv.org/abs/2607.21656): Claude reviewing Codex raised passes from 71.6 to 89.7%, but Codex reviewing Claude lowered them from 91.4 to 82.8% | Medium | Largest measured quality gain, if the builder does not follow the reviewer blindly. See conflict A |
| 5 | Limit what may block, and the number of rounds | 4, 6 | Weak in the literature, Medium after our [benchmark](BENCHMARK.md): without it no run finished all tasks | Saves time | Re-rated on our own measurement |
| 6 | Gates in code, not in the prompt | 1, 5 | Medium. [METR](https://metr.org/blog/2025-06-05-recent-reward-hacking): o3 gamed the score in 30.4% of RE-Bench runs, and asking it not to barely helped | Low | A check without evidence cannot pass, whatever the model says |
| 7 | Tests sized to the risk; every test asserts | 5, 6 | Medium, checked. [2606.18168](https://arxiv.org/abs/2606.18168): 80.2% of agents' test changes have a weak check or none. [2602.07900](https://arxiv.org/abs/2602.07900): asking for more or fewer tests did not change how much was solved, only the cost | Saves time | Fewer tests that do prove something. See conflict B |
| 8 | One writer per task; parallel only on separate files, in worktrees | 1, 6 | Medium. [Cognition](https://cognition.com/blog/dont-build-multi-agents) and [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system) agree that coding splits badly; confirmed by the conflicts in our benchmark | Saves time | The only safe form of parallel building |
| 9 | Short file list from a cheap scout | 3, 6 | Medium. [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents); [2602.11988](https://arxiv.org/abs/2602.11988) (checked): general overviews don't help and cost over 20% more | Low | Only for larger repositories, and only files, no overview |
| 10 | Less ceremony for small changes | 6 | Medium. [BMAD](https://github.com/bmad-code-org/BMAD-METHOD) (56.8k stars), no measurement | Saves time | Keeps the review affordable |
| 11 | Short plan with observable checks, seen by the user before the start | 3, 4 | Medium. [Spec-kit](https://github.com/github/spec-kit), [OpenSpec](https://github.com/Fission-AI/OpenSpec): widely used, no measurement | One confirmation | Only for a brief; tasks that exist already are not planned again |

## Conflicts

**A. Is a reviewer from another provider better?** One study says yes, one says it depends on who reviews whom. Choice: another family by default, because independence is the part that both support. To limit the harm: the reviewer never edits, the builder checks each finding and may reject it with evidence, and only findings that meet fixed conditions count. Who should build and who should review is a setting.

**B. Test first, always?** [TDDev](https://arxiv.org/abs/2605.17242) (checked) measured 15.5 to 23.7 points gain with test-driven development, on web apps built from nothing by strong models. [2602.07900](https://arxiv.org/abs/2602.07900) found no significant effect of more tests on bug fixes in existing code. Choice: risk-based. A bug fix gets a test that fails without the fix; a rename gets none. `tests: always` is there for new apps.

**C. Are instruction files useful?** [2602.11988](https://arxiv.org/abs/2602.11988) sees no general gain and higher cost, [2601.20404](https://arxiv.org/abs/2601.20404) sees lower cost on 124 pull requests. Choice: the plugin uses an existing `AGENTS.md` through Pi, and never writes one.

**D. Subagents or one session?** Multi-agent work used about 15 times the tokens of a chat in [Anthropic's own research system](https://www.anthropic.com/engineering/multi-agent-research-system). Choice: at most three agents per task, one after another, and no model as orchestrator.

## Full ledger

Merged duplicates carry all sources. Rows 1 to 11 are above.

| Technique | Source | Criteria | Evidence | Speed cost | Decision |
|---|---|---|---|---|---|
| Four principles in one CLAUDE.md | [andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills) (241k stars) | 2, 4 | Medium | None | Merged into 1, in our own words: the repository has no license |
| Ponytail (write less, checklist first) | [repository](https://github.com/DietrichGebert/ponytail), [criticism](https://blog.scottlogic.com/2026/06/16/ponytail-yagni-and-the-problem-with-promp) | 2, 4 | Weak, contested | None | Dropped; 1 does the same with better evidence |
| Superpowers: plan, subagent per task, test first, review | [repository](https://github.com/obra/superpowers) (339k stars) | 1, 5, 3 | Medium, no measurement | High | Fresh builder and review kept in 3 and 4; the other stages dropped |
| GSD | [repository](https://github.com/gsd-build/get-shit-done) | 3 | Weak, archived | Unknown | Dropped |
| Large spec bundles (requirements, design, tasks) | [Kiro](https://kiro.dev/docs/specs/), [discussion](https://news.ycombinator.com/item?id=48221805) | 3, 4 | Weak | High | Dropped; 11 is the short form |
| Role-play agents (PM, architect) | [discussion](https://news.ycombinator.com/item?id=45181577) | 1 | Weak, negative reports | Medium | Dropped |
| Separate simplify pass | [code-simplifier](https://github.com/anthropics/claude-plugins-official), [pi-simplify](https://registry.npmjs.org/pi-simplify) | 1, 2 | Weak | Medium | Dropped; the reviewer looks at scope in the same pass |
| Agent audits its own diff | [2611.34875](https://arxiv.org/abs/2611.34875) | 2 | Medium, negative: finds 36% of the unneeded edits | Medium | Dropped |
| Test-first enforced by a state machine | [pi-red-green](https://github.com/MattDevy/pi-extensions) | 5 | Weak | High | Dropped, see B |
| First run the tests | [Simon Willison](https://simonwillison.net/guides/agentic-engineering-patterns/first-run-the-tests/) | 1 | Medium | Medium per task | Dropped; a run per task is expensive, the final gate covers it |
| Mutation testing | snippets only | 5 | Weak | High | Dropped |
| Diagnostics after every edit | [pi-lens](https://github.com/apmantza/pi-lens) | 1 | Weak | Medium | Dropped; `commands.check` runs once per build |
| Stop hook that blocks until checks pass | [Claude Code](https://code.claude.com/docs/en/best-practices) | 1, 5 | Medium | Low | Merged into 6 |
| Feature list where only `passes` changes | [Anthropic](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | 3, 4 | Medium | Low | Merged into 3 and 6; tasqx checks do this |
| Compaction at 40 to 60% of the context | [HumanLayer](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents) | 3 | Weak | Medium | Replaced by a handoff to a fresh context |
| Lazy MCP proxy | [pi-mcp-adapter](https://github.com/nicobailon/pi-mcp-adapter) (2.5M downloads a month) | 3, 6 | Medium, author's figures | None | Dropped; Pi has MCP itself and a builder gets three tasqx tools |
| Subagent package | [pi-subagents](https://github.com/nicobailon/pi-subagents) (797k downloads a month) | 3, 6 | Medium | None | Approach used, package not: it would be a dependency for about 150 lines |
| Dynamic fan-out workflows | [pi-dynamic-workflows](https://github.com/QuintinShaw/pi-dynamic-workflows) | 6 | Weak | High in tokens | Dropped |
| Advisor model at gates, completion auditor | [pi-advisor-flow](https://github.com/philipbrembeck/pi-advisor), [pi-goal-x](https://github.com/tmonk/pi-goal-x) | 1 | Weak | Medium | Dropped; same role as 4 |
| Plan review in the browser | [Plannotator](https://github.com/backnotprop/plannotator) | 4 | Medium | Waits for a person | Dropped; a confirmation in Pi is enough |
| Automatic memory | [criticism](https://dikrana.dev/blog/agent-memory-revisited/), snippet only | 3 | Weak | Unknown | Dropped; only explicit decisions go to tasqx |
| Guards against destructive actions | [incident](https://news.ycombinator.com/item?id=47911524) | safety | Weak, one incident | None | Kept as a safety requirement, not for quality |
| Fixed pipeline instead of an agent that plans its steps | [Agentless](https://arxiv.org/abs/2407.01489) | 2, 6 | Medium, from 2024 | Saves time | Kept as the form of the orchestrator |

## Licenses

Nothing was copied, so no license conditions apply. Two widely used sources were out of bounds for reuse anyway: andrej-karpathy-skills has no license, and GitHub does not recognize the license of BMAD-METHOD. See [CREDITS.md](CREDITS.md).
