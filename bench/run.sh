#!/bin/bash
set -e
usage="run.sh <factory|plain> <n> <dev|held> <claude|gpt>"
arm=${1:?$usage} n=${2:?$usage} set=${3:?$usage} builder=${4:?$usage}
here=$(cd "$(dirname "$0")" && pwd)
run=${OUT:-/tmp/pi-factory-bench}/runs/$set-$builder-$arm-$n
mkdir -p "$(dirname "$run")"
mkdir "$run"
mkdir "$run/agent"
cp -r "$here/base" "$run/billing"
if [ "$set" = held ]; then mv "$run/billing/tasks" "$run/dev-tasks"; cp -r "$here/held/tasks" "$run/billing/tasks"; fi
export PI_CODING_AGENT_DIR=$run/agent TASQX_DB=$run/tasks.db TASQX_CONFIG_DIR=$run/tasqx
cd "$run/billing"
claude=openrouter/anthropic/claude-sonnet-5.5 gpt=openrouter/openai/gpt-6.2-sol
[ "$builder" = gpt ] && model=$gpt reviewer=$claude || { model=$claude; reviewer=$gpt; }
if [ "$arm" = factory ]; then
  mkdir -p .pi
  echo '{"models":{"reviewer":"'$reviewer'","scout":"openrouter/openai/gpt-6-luna"},"commands":{"final":"node --test"}}' > .pi/factory.json
  pi install "$here/.." </dev/null >/dev/null
fi
git init -q -b main
git config user.email bench@example.com
git config user.name Bench
git add .
git commit -qm start
git tag base
start=$(date +%s.%N)
if [ "$arm" = factory ]; then
  timeout 1500 pi -a --model $model:medium -p "/factory start ./tasks --yes" </dev/null > "$run/out.txt" 2>&1
  git checkout -q factory/billing
else
  timeout 1500 pi -a --model $model:medium --mode json -p "Work through the tasks in ./tasks/*.md one by one, in order. Make one git commit per task, with the task number in the message." </dev/null > "$run/out.jsonl"
fi
echo "$(date +%s.%N) - $start" | bc > "$run/seconds"
node "$here/check-$set.mjs" "$run/billing" > "$run/checks.json"
