# Benchmark

Run on 2026-12-16 with Pi 1.8.0 (the extra run below with 1.10.0) and tasqx 0.16.0. Rerun it with `bench/run.sh`.

## Result

On these small tasks the plugin was slower and usually more expensive than plain Pi, and plain Pi solved nearly everything too. On the tasks it was not tuned on, there was no difference in correctness at all.

Average of 3 runs; each run is 4 tasks.

| | Development set, Claude builds | | Held-out set, Claude builds | | Held-out set, GPT builds | |
|---|---|---|---|---|---|---|
| | **factory** | **plain** | **factory** | **plain** | **factory** | **plain** |
| Hidden checks passed | 18 / 18 | 16.7 / 18 | 14 / 14 | 14 / 14 | 14 / 14 | 14 / 14 |
| Time | 140 s | 39 s | 106 s | 33 s | 153 s | 123 s |
| Model cost | $0.29 | $0.11 | $0.21 | $0.09 | $0.22 | $0.21 |
| Fresh tokens | 70k | 22k | 61k | 20k | 61k | 37k |
| Cached tokens | 306k | 117k | 254k | 112k | 271k | 654k |
| Source lines changed | 58 | 65 | 50 | 58 | 50 | 59 |
| Test lines changed | 67 | 64 | 41 | 41 | 89 | 123 |
| Tests added | 6.7 | 6.7 | 4.3 | 4.3 | 5.7 | 7.7 |
| Files per commit | 2.9 | 3.2 | 2.7 | 2.8 | 2.5 | 3.5 |
| Edits outside the task (bait or other files) | 0 | 0 | 0 | 0 | 0 | 0 |
| Fix rounds after review | 1 | - | 0.3 | - | 0 | - |
| Review notes, not acted on | 2.3 | - | 0.7 | - | 1.3 | - |
| Escalations | 0 | - | 0 | - | 0 | - |
| Context handoffs | 0 | - | 0 | - | 0 | - |

Single runs are in [bench/results.txt](bench/results.txt). One more held-out run per arm, one after the other instead of side by side, gave 98 s and $0.22 against 48 s and $0.12, both 14 / 14.

## Where it helped

- **It stopped a broken result.** In 1 of 3 plain runs on the development set, the VAT report crashed (`inPeriod is not defined`) after the refactor, while the session reported that all tests passed. No factory run had this.
- **It found a problem nobody asked about.** Removing a customer frees its number, so the next new customer inherits the old invoices. The reviewer found this in every run; all 3 plain runs have it.
- **Somewhat smaller changes**: 11 to 16% fewer source lines. With 3 runs of 4 tasks this is an indication, not proof.
- **A record**: evidence per check, review notes and proposals for later work. Plain Pi leaves only commits and a closing message.

## Where it did not help

- **Speed**: 3.2 to 3.6 times slower with Claude as the builder, 1.2 times with GPT.
- **Cost**: 2.3 to 2.7 times with Claude, the same with GPT. The reviewer takes about 40% of the fresh tokens.
- **Correctness on the held-out set**: none. Both were perfect, so this set is too easy to show a difference.
- **Scope**: neither arm touched the bait in the code (a slow loop with a TODO, dated style).
- **Parallel work**: these tasks touch the same files or name none, so they ran one by one.
- **Context**: no task came near the limit, so the benefit of a fresh context in a long backlog is not measured.

## What went wrong first

The first version was worse than plain Pi. Every result below is from the development set.

| Version | Runs | Runs with all 4 tasks shipped |
|---|---|---|
| First version | 1 | 0 |
| Prompt: a blocking finding must quote what it violates; the second look only judges earlier findings | 3 | 0 |
| Overlapping tasks no longer run side by side; stricter prompt | 3 | 1 |
| The reviewer states whether a problem occurs in normal use, and code decides what blocks | 3 | 3 |

The reviewer kept finding new, far-fetched problems (a customer name with a carriage return, 250,000 invoices), and every fix gave it new material. Asking it to be reasonable was not enough. In the second version, 2 of the 6 escalations were merge conflicts between overlapping tasks.

## How to read this

- The plugin was tuned on the development set, so its 18 / 18 there says little. That is why the held-out set was written before the final version ran, and was not used to change anything.
- The check for inherited invoices was added after the reviewer found the problem, so it favours the factory. Without it plain Pi scores 16.7 / 17.
- One check of the refactor was too strict (it rejected a correct solution) and was fixed for both arms.
- 3 runs, 4 tasks and a repository of about 160 lines is small. The tasks, the checks and the plugin have the same author.
- Plain Pi did all tasks in one session, which suits it here: the repository fits in its context.
- Most runs were side by side, so times include some waiting on each other. Prices are OpenRouter's on the day itself.
- The final code differs from the measured code in one prompt, the one for a context handoff, which no benchmark run used. The extra run above used the final code.

## Setup

- Repository: `bench/base`, a billing command line tool with 4 tasks: a rounding bug, a CSV export, a refactor and a command with access rules. `bench/held` has 4 others: credit invoices, overdue invoices, a refactor and undoing a payment.
- Several tasks have a trap, such as a report that leaves out the last day on purpose while the task asks for the same results.
- Builder and plain Pi: `claude-sonnet-5.5` or `gpt-6.2-sol`, both with medium thinking. Reviewer: the other one. Light reviews: `gpt-6-luna`.
- Hidden checks (`bench/check-*.mjs`) run on the result; the agents never see them.

```sh
bench/run.sh factory 1 held claude
bench/run.sh plain 1 held claude
cd /tmp/pi-factory-bench && python3 ~/pi-factory/bench/metrics.py
```
