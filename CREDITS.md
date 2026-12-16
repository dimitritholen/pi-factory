# Credits

No code or prompt text was copied from any of these. The techniques are described in our own words, so a missing or restrictive license on the source does not carry over. Licenses were read from the GitHub API on 2026-12-16; "article" means a text without a software license. [RESEARCH.md](https://github.com/dimitritholen/pi-factory/blob/main/RESEARCH.md) has the evidence for each one.

| Technique in pi-factory | Source | License |
|---|---|---|
| One task per fresh context, state outside the context | [Ralph](https://ghuntley.com/ralph/), [snarktank/ralph](https://github.com/snarktank/ralph) | article, MIT |
| Checks that start open and are only marked with proof, one at a time | [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) (Anthropic) | article |
| Minimal-change instruction | [arXiv 2612.04613](https://arxiv.org/abs/2612.04613) | paper |
| Simplicity first, surgical changes | [andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills) | none stated, so not reused |
| Explicit statement of the authorized scope | [arXiv 2605.18583](https://arxiv.org/abs/2605.18583) | paper |
| Reviewer from another model family | [arXiv 2607.21656](https://arxiv.org/abs/2607.21656), [arXiv 2610.01471](https://arxiv.org/abs/2610.01471) | papers |
| Reviewer in a fresh context that skips style | [Claude Code best practices](https://code.claude.com/docs/en/best-practices) (Anthropic), [Multi-agents: what's actually working](https://cognition.com/blog/multi-agents-working) (Cognition) | articles |
| Fresh subagent per task, followed by a review | [Superpowers](https://github.com/obra/superpowers) | MIT |
| One writer per task; parallel only on separate files | [Don't build multi-agents](https://cognition.com/blog/dont-build-multi-agents) (Cognition), [Parallel agents with worktrees](https://raine.dev/blog/git-worktrees-parallel-agents/) | articles |
| Scout that returns a short file list | [Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) (Anthropic) | article |
| Less ceremony for small changes | [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | not recognized by GitHub, so not reused |
| A test must be able to fail, and must assert | [Red/green TDD](https://simonwillison.net/guides/agentic-engineering-patterns/red-green-tdd/) (Simon Willison), [arXiv 2606.18168](https://arxiv.org/abs/2606.18168) | article, paper |
| Gates in code instead of in the prompt | [Recent reward hacking](https://metr.org/blog/2025-06-05-recent-reward-hacking) (METR) | article |
| Child agents as separate `pi` processes | [pi-subagents](https://github.com/nicobailon/pi-subagents), and the subagent example of [Pi](https://github.com/earendil-works/pi) | MIT, MIT |

Runs on [Pi](https://github.com/earendil-works/pi) (MIT) and [tasqx](https://github.com/dimitritholen/tasqx), which you install separately.
